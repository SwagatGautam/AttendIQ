/**
 * Leave: application, quota enforcement and balances.
 *
 * This system approves on submission — there is no queue and no approver, so
 * every rule that would normally be a human's judgement call has to be a check
 * that runs *before* the row is written. Three limits apply:
 *
 *   • a yearly pool per paid type          (12 annual, 6 sick by default)
 *   • a combined cap per calendar month    (1.5 days by default)
 *   • unpaid leave, exempt from both       (see LEAVE_UNPAID_EXEMPT)
 *
 * Weekends and company holidays inside a range are never charged, so a Friday
 * → Monday absence costs two days, not four.
 */

import { HalfDaySlot, LeaveStatus, LeaveType, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  ANNUAL_LEAVE_QUOTA,
  SICK_LEAVE_QUOTA,
  MONTHLY_LEAVE_CAP,
  LEAVE_UNPAID_EXEMPT,
  LEAVE_MAX_BACKDATE_DAYS,
  LEAVE_MAX_ADVANCE_DAYS,
} from "./config";
import { getHolidayMap } from "./holidays";
import {
  addDaysToKey,
  addMonthsToKey,
  dateKeyToDayDate,
  dateKeysBetween,
  daysBetweenKeys,
  dayDateToKey,
  endOfMonthKey,
  isWorkingDay,
  leaveYearBounds,
  monthKey,
  monthKeyLabel,
  startOfMonthKey,
  toDateKey,
} from "./time";

/* ------------------------------------------------------------------ */
/* Shapes                                                              */
/* ------------------------------------------------------------------ */

export interface LeaveDayCharge {
  date: string;
  portion: number;
}

export interface LeaveRequestView {
  id: string;
  type: LeaveType;
  typeLabel: string;
  status: LeaveStatus;
  startDate: string;
  endDate: string;
  halfDay: HalfDaySlot;
  days: number;
  daysLabel: string;
  reason: string;
  contact: string | null;
  appliedAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** Whether the employee can still withdraw it (nothing in the past can be). */
  cancellable: boolean;
  dates: string[];
}

export interface PoolBalance {
  type: LeaveType;
  label: string;
  quota: number;
  used: number;
  remaining: number;
}

export interface MonthBucket {
  month: string;
  label: string;
  cap: number;
  used: number;
  remaining: number;
}

export interface LeaveBalance {
  yearLabel: string;
  startKey: string;
  endKey: string;
  pools: PoolBalance[];
  unpaidUsed: number;
  totalPaidUsed: number;
  totalPaidQuota: number;
  /** The bucket for the month being viewed, usually the current one. */
  currentMonth: MonthBucket;
  months: MonthBucket[];
}

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  ANNUAL: "Annual leave",
  SICK: "Sick leave",
  UNPAID: "Unpaid leave",
};

export const HALF_DAY_LABELS: Record<HalfDaySlot, string> = {
  NONE: "Full day",
  FIRST_HALF: "First half",
  SECOND_HALF: "Second half",
};

const QUOTAS: Record<LeaveType, number> = {
  ANNUAL: ANNUAL_LEAVE_QUOTA,
  SICK: SICK_LEAVE_QUOTA,
  UNPAID: Infinity,
};

const PAID_TYPES: LeaveType[] = [LeaveType.ANNUAL, LeaveType.SICK];

/** "half a day", "1 day", "2.5 days" — used in every message the user reads. */
export function formatDays(days: number): string {
  if (days === 0.5) return "half a day";
  if (days === 1) return "1 day";
  const rounded = Math.round(days * 2) / 2;
  return `${rounded % 1 === 0 ? rounded : rounded.toFixed(1)} days`;
}

/** Floating-point safety: quotas move in halves, so round to the nearest 0.5. */
const half = (n: number) => Math.round(n * 2) / 2;

/* ------------------------------------------------------------------ */
/* Charging a range                                                    */
/* ------------------------------------------------------------------ */

/**
 * Which days a request actually costs. Weekends and holidays inside the range
 * are skipped — they are already days off, and charging for them would quietly
 * halve everyone's entitlement.
 */
export function computeChargeableDays(params: {
  startKey: string;
  endKey: string;
  halfDay: HalfDaySlot;
  holidays: Map<string, unknown>;
}): LeaveDayCharge[] {
  const portion = params.halfDay === HalfDaySlot.NONE ? 1 : 0.5;

  return dateKeysBetween(params.startKey, params.endKey)
    .filter((key) => isWorkingDay(key) && !params.holidays.has(key))
    .map((date) => ({ date, portion }));
}

/* ------------------------------------------------------------------ */
/* Balances                                                            */
/* ------------------------------------------------------------------ */

type ChargedRow = {
  date: Date;
  portion: number;
  request: { type: LeaveType };
};

async function chargedDaysInRange(
  userId: string,
  startKey: string,
  endKey: string
): Promise<ChargedRow[]> {
  return prisma.leaveDay.findMany({
    where: {
      userId,
      date: { gte: dateKeyToDayDate(startKey), lte: dateKeyToDayDate(endKey) },
      request: { status: LeaveStatus.APPROVED },
    },
    select: { date: true, portion: true, request: { select: { type: true } } },
  });
}

/** Days that count against the monthly cap — paid types only. */
function countsTowardMonthlyCap(type: LeaveType): boolean {
  return !(LEAVE_UNPAID_EXEMPT && type === LeaveType.UNPAID);
}

export async function getLeaveBalance(
  userId: string,
  reference: string = toDateKey()
): Promise<LeaveBalance> {
  const { startKey, endKey, label } = leaveYearBounds(reference);
  const rows = await chargedDaysInRange(userId, startKey, endKey);

  const usedByType = new Map<LeaveType, number>();
  const usedByMonth = new Map<string, number>();

  for (const row of rows) {
    const type = row.request.type;
    usedByType.set(type, (usedByType.get(type) ?? 0) + row.portion);

    if (countsTowardMonthlyCap(type)) {
      const bucket = monthKey(dayDateToKey(row.date));
      usedByMonth.set(bucket, (usedByMonth.get(bucket) ?? 0) + row.portion);
    }
  }

  const pools: PoolBalance[] = PAID_TYPES.map((type) => {
    const used = half(usedByType.get(type) ?? 0);
    return {
      type,
      label: LEAVE_TYPE_LABELS[type],
      quota: QUOTAS[type],
      used,
      remaining: Math.max(0, half(QUOTAS[type] - used)),
    };
  });

  // Twelve buckets from the start of the leave year, so the UI can show the
  // whole year's shape rather than just this month's number.
  const months: MonthBucket[] = Array.from({ length: 12 }, (_, i) => {
    const bucket = monthKey(addMonthsToKey(startKey, i));
    const used = half(usedByMonth.get(bucket) ?? 0);
    return {
      month: bucket,
      label: monthKeyLabel(bucket),
      cap: MONTHLY_LEAVE_CAP,
      used,
      remaining: Math.max(0, half(MONTHLY_LEAVE_CAP - used)),
    };
  });

  const referenceMonth = monthKey(reference);
  const currentMonth =
    months.find((m) => m.month === referenceMonth) ??
    {
      month: referenceMonth,
      label: monthKeyLabel(referenceMonth),
      cap: MONTHLY_LEAVE_CAP,
      used: 0,
      remaining: MONTHLY_LEAVE_CAP,
    };

  return {
    yearLabel: label,
    startKey,
    endKey,
    pools,
    unpaidUsed: half(usedByType.get(LeaveType.UNPAID) ?? 0),
    totalPaidUsed: half(pools.reduce((sum, p) => sum + p.used, 0)),
    totalPaidQuota: pools.reduce((sum, p) => sum + p.quota, 0),
    currentMonth,
    months,
  };
}

/* ------------------------------------------------------------------ */
/* Applying                                                            */
/* ------------------------------------------------------------------ */

export type LeaveFailure = {
  ok: false;
  status: number;
  error: string;
  code:
    | "invalid_input"
    | "invalid_range"
    | "half_day_range"
    | "out_of_window"
    | "no_working_days"
    | "overlap"
    | "attendance_conflict"
    | "quota_exhausted"
    | "monthly_cap";
  meta?: Record<string, unknown>;
};

export type LeaveSuccess = {
  ok: true;
  request: LeaveRequestView;
  balance: LeaveBalance;
  message: string;
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Files a leave application and approves it in the same breath.
 *
 * Everything that could reject the request is checked first; once the
 * transaction opens, the only remaining failure mode is a concurrent request
 * claiming the same date, which the unique index on (userId, date) catches.
 */
export async function applyForLeave(params: {
  userId: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  halfDay?: HalfDaySlot;
  reason: string;
  contact?: string | null;
  now?: Date;
}): Promise<LeaveSuccess | LeaveFailure> {
  const today = toDateKey(params.now ?? new Date());
  const halfDay = params.halfDay ?? HalfDaySlot.NONE;
  const reason = params.reason?.trim() ?? "";

  if (!DATE_KEY.test(params.startDate) || !DATE_KEY.test(params.endDate)) {
    return { ok: false, status: 400, code: "invalid_input", error: "Pick valid dates." };
  }
  if (!Object.values(LeaveType).includes(params.type)) {
    return { ok: false, status: 400, code: "invalid_input", error: "Pick a leave type." };
  }
  if (reason.length < 3) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      error: "Add a short reason — it is the only record of why you were away.",
    };
  }

  const startKey = params.startDate;
  const endKey = params.endDate;

  if (endKey < startKey) {
    return {
      ok: false,
      status: 400,
      code: "invalid_range",
      error: "The last day cannot fall before the first day.",
    };
  }
  if (halfDay !== HalfDaySlot.NONE && startKey !== endKey) {
    return {
      ok: false,
      status: 400,
      code: "half_day_range",
      error: "A half day applies to one date only. Pick the same start and end date.",
    };
  }

  const backdated = daysBetweenKeys(startKey, today);
  if (backdated > LEAVE_MAX_BACKDATE_DAYS) {
    return {
      ok: false,
      status: 400,
      code: "out_of_window",
      error: `You can backdate leave by up to ${LEAVE_MAX_BACKDATE_DAYS} days. That date is ${backdated} days ago — ask an admin to record it for you.`,
    };
  }
  const ahead = daysBetweenKeys(today, endKey);
  if (ahead > LEAVE_MAX_ADVANCE_DAYS) {
    return {
      ok: false,
      status: 400,
      code: "out_of_window",
      error: `Leave can only be booked up to ${LEAVE_MAX_ADVANCE_DAYS} days ahead.`,
    };
  }

  const holidays = await getHolidayMap(startKey, endKey);
  const charges = computeChargeableDays({ startKey, endKey, halfDay, holidays });

  if (charges.length === 0) {
    return {
      ok: false,
      status: 400,
      code: "no_working_days",
      error:
        "Every day in that range is already a day off or a company holiday, so there is nothing to book.",
    };
  }

  const requestedDays = half(charges.reduce((sum, c) => sum + c.portion, 0));
  const dates = charges.map((c) => c.date);

  /* --- Already booked? ------------------------------------------- */

  const clash = await prisma.leaveDay.findFirst({
    where: {
      userId: params.userId,
      date: { in: dates.map(dateKeyToDayDate) },
      request: { status: LeaveStatus.APPROVED },
    },
    select: { date: true, request: { select: { type: true } } },
    orderBy: { date: "asc" },
  });

  if (clash) {
    const when = dayDateToKey(clash.date);
    return {
      ok: false,
      status: 409,
      code: "overlap",
      error: `You already have ${LEAVE_TYPE_LABELS[clash.request.type].toLowerCase()} booked on ${when}. Cancel it first if you want to change it.`,
      meta: { date: when },
    };
  }

  /* --- Already worked that day? ----------------------------------- */

  // Only full days conflict: a half day is exactly how someone records leaving
  // at lunch on a day they also worked.
  if (halfDay === HalfDaySlot.NONE) {
    const worked = await prisma.attendance.findFirst({
      where: {
        userId: params.userId,
        date: { in: dates.map(dateKeyToDayDate) },
        sessions: { some: {} },
      },
      select: { date: true },
      orderBy: { date: "asc" },
    });

    if (worked) {
      const when = dayDateToKey(worked.date);
      return {
        ok: false,
        status: 409,
        code: "attendance_conflict",
        error: `You have attendance recorded on ${when}, so it cannot be a full day of leave. Apply for a half day instead.`,
        meta: { date: when },
      };
    }
  }

  /* --- Quotas ----------------------------------------------------- */

  const exemptFromQuota = LEAVE_UNPAID_EXEMPT && params.type === LeaveType.UNPAID;

  if (!exemptFromQuota) {
    // A range can straddle a leave-year boundary, so charge each year's slice
    // against that year's pool rather than assuming one.
    const byYear = new Map<string, { label: string; days: number; startKey: string }>();
    for (const charge of charges) {
      const bounds = leaveYearBounds(charge.date);
      const entry = byYear.get(bounds.startKey) ?? {
        label: bounds.label,
        days: 0,
        startKey: bounds.startKey,
      };
      entry.days += charge.portion;
      byYear.set(bounds.startKey, entry);
    }

    for (const [yearStart, slice] of byYear) {
      const balance = await getLeaveBalance(params.userId, yearStart);
      const pool = balance.pools.find((p) => p.type === params.type);
      if (!pool) continue;

      if (half(slice.days) > pool.remaining) {
        const spent = pool.remaining === 0;
        return {
          ok: false,
          status: 409,
          code: "quota_exhausted",
          error: spent
            ? `Your ${pool.label.toLowerCase()} for ${slice.label} is fully used (${pool.quota} days). You can still apply as unpaid leave.`
            : `That needs ${formatDays(half(slice.days))} but only ${formatDays(pool.remaining)} of ${pool.label.toLowerCase()} remain for ${slice.label}.`,
          meta: {
            remaining: pool.remaining,
            requested: half(slice.days),
            quota: pool.quota,
            year: slice.label,
          },
        };
      }
    }

    /* --- Monthly cap ---------------------------------------------- */

    const byMonth = new Map<string, number>();
    for (const charge of charges) {
      const bucket = monthKey(charge.date);
      byMonth.set(bucket, (byMonth.get(bucket) ?? 0) + charge.portion);
    }

    for (const [bucket, requested] of byMonth) {
      const monthStart = `${bucket}-01`;
      const rows = await chargedDaysInRange(
        params.userId,
        monthStart,
        endOfMonthKey(monthStart)
      );
      const alreadyUsed = half(
        rows
          .filter((r) => countsTowardMonthlyCap(r.request.type))
          .reduce((sum, r) => sum + r.portion, 0)
      );
      const remaining = Math.max(0, half(MONTHLY_LEAVE_CAP - alreadyUsed));

      if (half(requested) > remaining) {
        const nextReset = startOfMonthKey(addMonthsToKey(monthStart, 1));
        return {
          ok: false,
          status: 409,
          code: "monthly_cap",
          error:
            remaining === 0
              ? `You have used your full ${formatDays(MONTHLY_LEAVE_CAP)} of leave for ${monthKeyLabel(bucket)}. Your next ${formatDays(MONTHLY_LEAVE_CAP)} unlock on ${nextReset}.`
              : `${monthKeyLabel(bucket)} allows ${formatDays(MONTHLY_LEAVE_CAP)} of leave and you have ${formatDays(remaining)} left, but this needs ${formatDays(half(requested))}.`,
          meta: {
            month: bucket,
            cap: MONTHLY_LEAVE_CAP,
            used: alreadyUsed,
            remaining,
            requested: half(requested),
            resetsOn: nextReset,
          },
        };
      }
    }
  }

  /* --- Write ------------------------------------------------------ */

  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
      const request = await tx.leaveRequest.create({
        data: {
          userId: params.userId,
          type: params.type,
          status: LeaveStatus.APPROVED,
          startDate: dateKeyToDayDate(startKey),
          endDate: dateKeyToDayDate(endKey),
          halfDay,
          days: requestedDays,
          reason,
          contact: params.contact?.trim() || null,
        },
      });

      await tx.leaveDay.createMany({
        data: charges.map((c) => ({
          leaveRequestId: request.id,
          userId: params.userId,
          date: dateKeyToDayDate(c.date),
          portion: c.portion,
        })),
      });

      return request;
    });
  } catch (err) {
    // Two applications racing for the same date: the loser lands here.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return {
        ok: false,
        status: 409,
        code: "overlap",
        error: "One of those dates was just booked by another request. Reload and try again.",
      };
    }
    throw err;
  }

  const balance = await getLeaveBalance(params.userId, startKey);
  const view = toRequestView({ ...created, dayEntries: charges.map((c) => ({ date: dateKeyToDayDate(c.date) })) }, today);

  const remainingNote = exemptFromQuota
    ? "Unpaid leave does not touch your balance."
    : `${formatDays(balance.currentMonth.remaining)} left in ${balance.currentMonth.label}.`;

  return {
    ok: true,
    request: view,
    balance,
    message: `Approved — ${formatDays(requestedDays)} of ${LEAVE_TYPE_LABELS[params.type].toLowerCase()} from ${startKey}. ${remainingNote}`,
  };
}

/* ------------------------------------------------------------------ */
/* Cancelling                                                          */
/* ------------------------------------------------------------------ */

/**
 * Withdraws a request and frees the dates. Only leave that has not started can
 * be cancelled — once a day is in the past, the record of it stands.
 */
export async function cancelLeave(params: {
  userId: string;
  requestId: string;
  reason?: string | null;
  isAdmin?: boolean;
  now?: Date;
}): Promise<
  { ok: true; balance: LeaveBalance; message: string } | { ok: false; status: number; error: string }
> {
  const today = toDateKey(params.now ?? new Date());

  const request = await prisma.leaveRequest.findUnique({
    where: { id: params.requestId },
    select: { id: true, userId: true, status: true, startDate: true, days: true, type: true },
  });

  if (!request || (!params.isAdmin && request.userId !== params.userId)) {
    return { ok: false, status: 404, error: "That leave request no longer exists." };
  }
  if (request.status === LeaveStatus.CANCELLED) {
    return { ok: false, status: 409, error: "That request is already cancelled." };
  }

  const startKey = dayDateToKey(request.startDate);
  if (startKey < today && !params.isAdmin) {
    return {
      ok: false,
      status: 409,
      error: "Leave that has already started cannot be withdrawn. Ask an admin to amend it.",
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.leaveRequest.update({
      where: { id: request.id },
      data: {
        status: LeaveStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason: params.reason?.trim() || null,
      },
    });
    // Deleting the day rows is what returns the dates to the pool and lifts the
    // unique constraint so they can be booked again.
    await tx.leaveDay.deleteMany({ where: { leaveRequestId: request.id } });
  });

  const balance = await getLeaveBalance(request.userId, startKey);
  return {
    ok: true,
    balance,
    message: `Withdrawn — ${formatDays(request.days)} returned to your balance.`,
  };
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

type RequestRow = {
  id: string;
  type: LeaveType;
  status: LeaveStatus;
  startDate: Date;
  endDate: Date;
  halfDay: HalfDaySlot;
  days: number;
  reason: string;
  contact: string | null;
  appliedAt: Date;
  cancelledAt: Date | null;
  cancelReason: string | null;
  dayEntries: { date: Date }[];
};

function toRequestView(row: RequestRow, today: string): LeaveRequestView {
  const startDate = dayDateToKey(row.startDate);
  return {
    id: row.id,
    type: row.type,
    typeLabel: LEAVE_TYPE_LABELS[row.type],
    status: row.status,
    startDate,
    endDate: dayDateToKey(row.endDate),
    halfDay: row.halfDay,
    days: row.days,
    daysLabel: formatDays(row.days),
    reason: row.reason,
    contact: row.contact,
    appliedAt: row.appliedAt.toISOString(),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancelReason: row.cancelReason,
    cancellable: row.status === LeaveStatus.APPROVED && startDate >= today,
    dates: row.dayEntries.map((d) => dayDateToKey(d.date)).sort(),
  };
}

export async function listLeaveRequests(
  userId: string,
  options: { limit?: number; year?: string } = {}
): Promise<LeaveRequestView[]> {
  const today = toDateKey();
  const bounds = options.year ? leaveYearBounds(options.year) : null;

  const rows = await prisma.leaveRequest.findMany({
    where: {
      userId,
      ...(bounds
        ? {
            startDate: {
              gte: dateKeyToDayDate(bounds.startKey),
              lte: dateKeyToDayDate(bounds.endKey),
            },
          }
        : {}),
    },
    include: { dayEntries: { select: { date: true } } },
    orderBy: [{ startDate: "desc" }, { appliedAt: "desc" }],
    take: options.limit ?? 100,
  });

  return rows.map((r) => toRequestView(r, today));
}

export interface LeaveDayInfo {
  type: LeaveType;
  typeLabel: string;
  portion: number;
  halfDay: HalfDaySlot;
  requestId: string;
  reason: string;
}

/** Leave lookup for one person over a range — used by the weekly report. */
export async function getLeaveDayMap(
  userId: string,
  fromKey: string,
  toKey: string
): Promise<Map<string, LeaveDayInfo>> {
  const rows = await prisma.leaveDay.findMany({
    where: {
      userId,
      date: { gte: dateKeyToDayDate(fromKey), lte: dateKeyToDayDate(toKey) },
      request: { status: LeaveStatus.APPROVED },
    },
    select: {
      date: true,
      portion: true,
      request: { select: { id: true, type: true, halfDay: true, reason: true } },
    },
  });

  return new Map(
    rows.map((r) => [
      dayDateToKey(r.date),
      {
        type: r.request.type,
        typeLabel: LEAVE_TYPE_LABELS[r.request.type],
        portion: r.portion,
        halfDay: r.request.halfDay,
        requestId: r.request.id,
        reason: r.request.reason,
      },
    ])
  );
}

/** The same lookup for everyone at once, keyed "userId|date". */
export async function getTeamLeaveDayMap(
  fromKey: string,
  toKey: string
): Promise<Map<string, LeaveDayInfo>> {
  const rows = await prisma.leaveDay.findMany({
    where: {
      date: { gte: dateKeyToDayDate(fromKey), lte: dateKeyToDayDate(toKey) },
      request: { status: LeaveStatus.APPROVED },
    },
    select: {
      userId: true,
      date: true,
      portion: true,
      request: { select: { id: true, type: true, halfDay: true, reason: true } },
    },
  });

  return new Map(
    rows.map((r) => [
      `${r.userId}|${dayDateToKey(r.date)}`,
      {
        type: r.request.type,
        typeLabel: LEAVE_TYPE_LABELS[r.request.type],
        portion: r.portion,
        halfDay: r.request.halfDay,
        requestId: r.request.id,
        reason: r.request.reason,
      },
    ])
  );
}

export interface AbsentColleague {
  userId: string;
  name: string | null;
  email: string;
  department: string | null;
  type: LeaveType;
  typeLabel: string;
  halfDay: HalfDaySlot;
  portion: number;
  startDate: string;
  endDate: string;
  /** Working days until they are back, 0 when they return tomorrow. */
  returnsOn: string;
}

/** Who is off on a given day — the "out today" strip on the dashboard. */
export async function getWhoIsOut(dateKey: string = toDateKey()): Promise<AbsentColleague[]> {
  const rows = await prisma.leaveDay.findMany({
    where: {
      date: dateKeyToDayDate(dateKey),
      request: { status: LeaveStatus.APPROVED },
      user: { active: true },
    },
    select: {
      portion: true,
      user: { select: { id: true, name: true, email: true, department: true } },
      request: { select: { type: true, halfDay: true, startDate: true, endDate: true } },
    },
  });

  return rows
    .map((r) => ({
      userId: r.user.id,
      name: r.user.name,
      email: r.user.email,
      department: r.user.department,
      type: r.request.type,
      typeLabel: LEAVE_TYPE_LABELS[r.request.type],
      halfDay: r.request.halfDay,
      portion: r.portion,
      startDate: dayDateToKey(r.request.startDate),
      endDate: dayDateToKey(r.request.endDate),
      returnsOn: addDaysToKey(dayDateToKey(r.request.endDate), 1),
    }))
    .sort((a, b) => (a.name ?? a.email).localeCompare(b.name ?? b.email));
}

/** Everyone's booked leave in a window, for the shared team calendar. */
export async function getLeaveCalendar(
  fromKey: string,
  toKey: string
): Promise<{
  from: string;
  to: string;
  entries: {
    userId: string;
    name: string | null;
    email: string;
    department: string | null;
    date: string;
    type: LeaveType;
    typeLabel: string;
    halfDay: HalfDaySlot;
    portion: number;
  }[];
}> {
  const rows = await prisma.leaveDay.findMany({
    where: {
      date: { gte: dateKeyToDayDate(fromKey), lte: dateKeyToDayDate(toKey) },
      request: { status: LeaveStatus.APPROVED },
      user: { active: true },
    },
    select: {
      date: true,
      portion: true,
      user: { select: { id: true, name: true, email: true, department: true } },
      request: { select: { type: true, halfDay: true } },
    },
    orderBy: { date: "asc" },
  });

  return {
    from: fromKey,
    to: toKey,
    entries: rows.map((r) => ({
      userId: r.user.id,
      name: r.user.name,
      email: r.user.email,
      department: r.user.department,
      date: dayDateToKey(r.date),
      type: r.request.type,
      typeLabel: LEAVE_TYPE_LABELS[r.request.type],
      halfDay: r.request.halfDay,
      portion: r.portion,
    })),
  };
}
