/**
 * Regularization: recording a day the geofence could not.
 *
 * A strict geofence is right for the common case and wrong for the honest
 * exceptions — a dead phone, a denied permission, a client site, a day worked
 * from home. Without a way to correct those, people learn to distrust the
 * numbers. So this exists, it is auto-approved like leave, and every row keeps
 * the employee's stated reason so an admin can always see what was claimed and
 * by whom.
 *
 * These never become AttendanceSession rows. A session means "the server
 * verified this person's coordinates"; a regularization means "this person
 * asserts they worked". Keeping them apart is what makes the geofenced record
 * worth trusting — reports merge them at read time and label the difference.
 */

import { RegularizationStatus, RegularizationType, LeaveStatus, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { REGULARIZATION_MAX_BACKDATE_DAYS, HALF_DAY_MINUTES } from "./config";
import {
  dateKeyToDayDate,
  dayDateToKey,
  daysBetweenKeys,
  isWorkingDay,
  minutesBetween,
  toDateKey,
} from "./time";

export const REGULARIZATION_LABELS: Record<RegularizationType, string> = {
  MISSED_PUNCH: "Missed punch",
  WORK_FROM_HOME: "Work from home",
  ON_DUTY: "On duty",
};

export const REGULARIZATION_BLURBS: Record<RegularizationType, string> = {
  MISSED_PUNCH: "You were at the office but the app did not record it.",
  WORK_FROM_HOME: "You worked a full day remotely.",
  ON_DUTY: "You were off-site on company business — client visit, field work, conference.",
};

export interface RegularizationView {
  id: string;
  date: string;
  type: RegularizationType;
  typeLabel: string;
  status: RegularizationStatus;
  requestedIn: string;
  requestedOut: string;
  minutes: number;
  reason: string;
  appliedAt: string;
  cancelledAt: string | null;
  cancellable: boolean;
}

type RegularizationRow = {
  id: string;
  date: Date;
  type: RegularizationType;
  status: RegularizationStatus;
  requestedIn: Date;
  requestedOut: Date;
  reason: string;
  appliedAt: Date;
  cancelledAt: Date | null;
};

function toView(row: RegularizationRow): RegularizationView {
  return {
    id: row.id,
    date: dayDateToKey(row.date),
    type: row.type,
    typeLabel: REGULARIZATION_LABELS[row.type],
    status: row.status,
    requestedIn: row.requestedIn.toISOString(),
    requestedOut: row.requestedOut.toISOString(),
    minutes: minutesBetween(row.requestedIn, row.requestedOut),
    reason: row.reason,
    appliedAt: row.appliedAt.toISOString(),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancellable: row.status === RegularizationStatus.APPROVED,
  };
}

export type RegularizationFailure = {
  ok: false;
  status: number;
  error: string;
  code:
    | "invalid_input"
    | "future_day"
    | "out_of_window"
    | "non_working_day"
    | "duplicate"
    | "on_leave"
    | "already_recorded";
};

export type RegularizationSuccess = {
  ok: true;
  regularization: RegularizationView;
  message: string;
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export async function applyForRegularization(params: {
  userId: string;
  date: string;
  type: RegularizationType;
  requestedIn: string;
  requestedOut: string;
  reason: string;
  now?: Date;
}): Promise<RegularizationSuccess | RegularizationFailure> {
  const today = toDateKey(params.now ?? new Date());
  const reason = params.reason?.trim() ?? "";

  if (!DATE_KEY.test(params.date)) {
    return { ok: false, status: 400, code: "invalid_input", error: "Pick a valid date." };
  }
  if (!Object.values(RegularizationType).includes(params.type)) {
    return { ok: false, status: 400, code: "invalid_input", error: "Pick a request type." };
  }
  if (reason.length < 3) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      error: "Explain briefly what happened — this is the only record of it.",
    };
  }

  const checkIn = new Date(params.requestedIn);
  const checkOut = new Date(params.requestedOut);

  if (Number.isNaN(checkIn.getTime()) || Number.isNaN(checkOut.getTime())) {
    return { ok: false, status: 400, code: "invalid_input", error: "Enter valid times." };
  }
  if (checkOut <= checkIn) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      error: "The finish time has to be after the start time.",
    };
  }
  if (toDateKey(checkIn) !== params.date) {
    return {
      ok: false,
      status: 400,
      code: "invalid_input",
      error: "The times must fall on the date you are correcting.",
    };
  }

  if (params.date > today) {
    return {
      ok: false,
      status: 400,
      code: "future_day",
      error: "You cannot regularize a day that has not happened yet.",
    };
  }

  const age = daysBetweenKeys(params.date, today);
  if (age > REGULARIZATION_MAX_BACKDATE_DAYS) {
    return {
      ok: false,
      status: 400,
      code: "out_of_window",
      error: `Corrections close after ${REGULARIZATION_MAX_BACKDATE_DAYS} days. That day is ${age} days ago — an admin can still amend it.`,
    };
  }

  if (!isWorkingDay(params.date)) {
    return {
      ok: false,
      status: 400,
      code: "non_working_day",
      error: "That date is not a working day, so there is nothing to correct.",
    };
  }

  const dayDate = dateKeyToDayDate(params.date);

  const onLeave = await prisma.leaveDay.findFirst({
    where: { userId: params.userId, date: dayDate, request: { status: LeaveStatus.APPROVED } },
    select: { id: true },
  });
  if (onLeave) {
    return {
      ok: false,
      status: 409,
      code: "on_leave",
      error: "You are booked on leave that day. Cancel the leave first if you actually worked.",
    };
  }

  const completed = await prisma.attendanceSession.findFirst({
    where: { userId: params.userId, attendance: { date: dayDate }, checkOutAt: { not: null } },
    select: { id: true },
  });
  if (completed) {
    return {
      ok: false,
      status: 409,
      code: "already_recorded",
      error: "That day already has a completed check-in and check-out, so there is nothing to fix.",
    };
  }

  let created;
  try {
    created = await prisma.regularization.create({
      data: {
        userId: params.userId,
        date: dayDate,
        type: params.type,
        requestedIn: checkIn,
        requestedOut: checkOut,
        reason,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return {
        ok: false,
        status: 409,
        code: "duplicate",
        error: "You already have a correction on file for that day. Withdraw it to file a new one.",
      };
    }
    throw err;
  }

  const minutes = minutesBetween(checkIn, checkOut);
  const short = minutes < HALF_DAY_MINUTES;

  return {
    ok: true,
    regularization: toView(created),
    message: `Approved — ${params.date} recorded as ${REGULARIZATION_LABELS[params.type].toLowerCase()}${
      short ? " (counts as a half day at those hours)" : ""
    }.`,
  };
}

export async function cancelRegularization(params: {
  userId: string;
  id: string;
  isAdmin?: boolean;
}): Promise<{ ok: true; message: string } | { ok: false; status: number; error: string }> {
  const row = await prisma.regularization.findUnique({
    where: { id: params.id },
    select: { id: true, userId: true, status: true, date: true },
  });

  if (!row || (!params.isAdmin && row.userId !== params.userId)) {
    return { ok: false, status: 404, error: "That request no longer exists." };
  }
  if (row.status === RegularizationStatus.CANCELLED) {
    return { ok: false, status: 409, error: "That request is already withdrawn." };
  }

  // Deleted rather than flagged: the unique index is on (userId, date), so a
  // withdrawn correction has to free the day up for a corrected one.
  await prisma.regularization.delete({ where: { id: row.id } });

  return { ok: true, message: `Correction for ${dayDateToKey(row.date)} withdrawn.` };
}

export async function listRegularizations(
  userId: string,
  limit = 50
): Promise<RegularizationView[]> {
  const rows = await prisma.regularization.findMany({
    where: { userId },
    orderBy: { date: "desc" },
    take: limit,
  });
  return rows.map(toView);
}

export interface RegularizationInfo {
  id: string;
  type: RegularizationType;
  typeLabel: string;
  requestedIn: Date;
  requestedOut: Date;
  minutes: number;
  reason: string;
}

/** Corrections for one person over a range, keyed by calendar day. */
export async function getRegularizationMap(
  userId: string,
  fromKey: string,
  toKey: string
): Promise<Map<string, RegularizationInfo>> {
  const rows = await prisma.regularization.findMany({
    where: {
      userId,
      status: RegularizationStatus.APPROVED,
      date: { gte: dateKeyToDayDate(fromKey), lte: dateKeyToDayDate(toKey) },
    },
  });

  return new Map(
    rows.map((r) => [
      dayDateToKey(r.date),
      {
        id: r.id,
        type: r.type,
        typeLabel: REGULARIZATION_LABELS[r.type],
        requestedIn: r.requestedIn,
        requestedOut: r.requestedOut,
        minutes: minutesBetween(r.requestedIn, r.requestedOut),
        reason: r.reason,
      },
    ])
  );
}

/** The same lookup for everyone at once, keyed "userId|date". */
export async function getTeamRegularizationMap(
  fromKey: string,
  toKey: string
): Promise<Map<string, RegularizationInfo>> {
  const rows = await prisma.regularization.findMany({
    where: {
      status: RegularizationStatus.APPROVED,
      date: { gte: dateKeyToDayDate(fromKey), lte: dateKeyToDayDate(toKey) },
    },
  });

  return new Map(
    rows.map((r) => [
      `${r.userId}|${dayDateToKey(r.date)}`,
      {
        id: r.id,
        type: r.type,
        typeLabel: REGULARIZATION_LABELS[r.type],
        requestedIn: r.requestedIn,
        requestedOut: r.requestedOut,
        minutes: minutesBetween(r.requestedIn, r.requestedOut),
        reason: r.reason,
      },
    ])
  );
}
