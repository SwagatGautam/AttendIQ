import { AttendanceStatus, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  GRACE_MINUTES,
  HALF_DAY_MINUTES,
  EXPECTED_WORK_MINUTES,
  MAX_ACCURACY_METERS,
  ENFORCE_GEOFENCE_ON_CHECKOUT,
} from "./config";
import { evaluateGeofence, type ParsedFix } from "./geo";
import { getActiveOffice } from "./office";
import { getHolidayMap, type HolidayView } from "./holidays";
import { getLeaveDayMap, getTeamLeaveDayMap, type LeaveDayInfo } from "./leave";
import {
  getRegularizationMap,
  getTeamRegularizationMap,
  type RegularizationInfo,
} from "./regularization";
import {
  addDaysToKey,
  dateKeyToDayDate,
  dayDateToKey,
  formatOfficeTime,
  isFutureDay,
  isWorkingDay,
  minutesBetween,
  signedMinutesBetween,
  startOfWeekKey,
  toDateKey,
  weekKeys,
  workEndInstant,
  workStartInstant,
} from "./time";

/* ------------------------------------------------------------------ */
/* Shapes returned to the client                                       */
/* ------------------------------------------------------------------ */

export type DayState =
  | AttendanceStatus
  | "NO_RECORD"
  | "IN_PROGRESS"
  /** A company holiday nobody was expected to work. */
  | "HOLIDAY"
  /** Approved leave covering the whole day. */
  | "ON_LEAVE";

export interface SessionView {
  id: string;
  checkInAt: string;
  checkOutAt: string | null;
  durationMinutes: number | null;
  checkInDistance: number;
  checkOutDistance: number | null;
  checkOutOffsite: boolean;
  isOpen: boolean;
}

export interface DayHoliday {
  name: string;
  optional: boolean;
}

export interface DayLeave {
  type: string;
  typeLabel: string;
  portion: number;
  halfDay: string;
  reason: string;
}

export interface DayRegularization {
  id: string;
  type: string;
  typeLabel: string;
  reason: string;
  minutes: number;
  requestedIn: string;
  requestedOut: string;
}

/**
 * Everything about a day that does not come from its own sessions: whether it
 * was a holiday, whether the person was on leave, whether they filed a
 * correction. Reports resolve these in bulk and hand them to `toDayView`.
 */
export interface DayContext {
  holiday?: DayHoliday | null;
  leave?: DayLeave | null;
  regularization?: DayRegularization | null;
}

export interface DayView {
  date: string;
  weekday: string;
  isWorkingDay: boolean;
  isFuture: boolean;
  state: DayState;
  firstCheckIn: string | null;
  lastCheckOut: string | null;
  workedMinutes: number;
  lateMinutes: number;
  withinGrace: boolean;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  /** Minutes this person was actually expected to work. 0 on a day off. */
  expectedMinutes: number;
  sessions: SessionView[];
  holiday: DayHoliday | null;
  leave: DayLeave | null;
  regularization: DayRegularization | null;
  /** True when the hours came from a correction rather than a verified punch. */
  viaRegularization: boolean;
}

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const attendanceWithSessions = {
  sessions: { orderBy: { checkInAt: "asc" } },
} satisfies Prisma.AttendanceInclude;

type AttendanceRecord = Prisma.AttendanceGetPayload<{
  include: typeof attendanceWithSessions;
}>;

/* ------------------------------------------------------------------ */
/* Derivation                                                          */
/* ------------------------------------------------------------------ */

interface Aggregates {
  firstCheckIn: Date | null;
  lastCheckOut: Date | null;
  workedMinutes: number;
  lateMinutes: number;
  withinGrace: boolean;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  status: AttendanceStatus;
  hasOpenSession: boolean;
}

type SessionLike = {
  checkInAt: Date;
  checkOutAt: Date | null;
  durationMinutes: number | null;
};

/**
 * Recomputes every derived field for a day from its raw sessions. Called after
 * each mutation so aggregates can never drift from the underlying sessions.
 */
export function deriveAggregates(dateKey: string, sessions: SessionLike[]): Aggregates {
  const empty: Aggregates = {
    firstCheckIn: null,
    lastCheckOut: null,
    workedMinutes: 0,
    lateMinutes: 0,
    withinGrace: true,
    earlyLeaveMinutes: 0,
    overtimeMinutes: 0,
    status: AttendanceStatus.PRESENT,
    hasOpenSession: false,
  };
  if (sessions.length === 0) return empty;

  const hasOpenSession = sessions.some((s) => s.checkOutAt === null);

  const firstCheckIn = sessions.reduce<Date>(
    (min, s) => (s.checkInAt < min ? s.checkInAt : min),
    sessions[0].checkInAt
  );

  const closed = sessions.filter(
    (s): s is SessionLike & { checkOutAt: Date } => s.checkOutAt !== null
  );

  const lastCheckOut = closed.length
    ? closed.reduce<Date>(
        (max, s) => (s.checkOutAt > max ? s.checkOutAt : max),
        closed[0].checkOutAt
      )
    : null;

  const workedMinutes = sessions.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0);

  // Lateness is measured from the scheduled start; the grace window decides
  // whether that lateness is *held against* the employee, not whether it exists.
  const lateMinutes = Math.max(0, signedMinutesBetween(workStartInstant(dateKey), firstCheckIn));
  const withinGrace = lateMinutes <= GRACE_MINUTES;

  let earlyLeaveMinutes = 0;
  let overtimeMinutes = 0;

  // Early-leave and overtime only mean something once the day is closed out.
  if (lastCheckOut && !hasOpenSession) {
    const scheduledEnd = workEndInstant(dateKey);
    const delta = signedMinutesBetween(scheduledEnd, lastCheckOut);
    if (delta < 0) earlyLeaveMinutes = -delta;
    else overtimeMinutes = delta;
  }

  let status: AttendanceStatus;
  if (hasOpenSession) {
    status = withinGrace ? AttendanceStatus.PRESENT : AttendanceStatus.LATE;
  } else if (workedMinutes < HALF_DAY_MINUTES) {
    status = AttendanceStatus.HALF_DAY;
  } else if (!withinGrace) {
    status = AttendanceStatus.LATE;
  } else {
    status = AttendanceStatus.PRESENT;
  }

  return {
    firstCheckIn,
    lastCheckOut,
    workedMinutes,
    lateMinutes,
    withinGrace,
    earlyLeaveMinutes,
    overtimeMinutes,
    status,
    hasOpenSession,
  };
}

/** Persists freshly derived aggregates for a day. */
async function syncAggregates(
  tx: Prisma.TransactionClient,
  attendanceId: string,
  dateKey: string
): Promise<AttendanceRecord> {
  const sessions = await tx.attendanceSession.findMany({
    where: { attendanceId },
    orderBy: { checkInAt: "asc" },
  });

  const agg = deriveAggregates(dateKey, sessions);

  return tx.attendance.update({
    where: { id: attendanceId },
    data: {
      firstCheckIn: agg.firstCheckIn,
      lastCheckOut: agg.lastCheckOut,
      workedMinutes: agg.workedMinutes,
      lateMinutes: agg.lateMinutes,
      withinGrace: agg.withinGrace,
      earlyLeaveMinutes: agg.earlyLeaveMinutes,
      overtimeMinutes: agg.overtimeMinutes,
      status: agg.status,
    },
    include: attendanceWithSessions,
  });
}

/* ------------------------------------------------------------------ */
/* Serialisation                                                       */
/* ------------------------------------------------------------------ */

function toSessionView(s: AttendanceRecord["sessions"][number]): SessionView {
  return {
    id: s.id,
    checkInAt: s.checkInAt.toISOString(),
    checkOutAt: s.checkOutAt?.toISOString() ?? null,
    durationMinutes: s.durationMinutes,
    checkInDistance: Math.round(s.checkInDistance),
    checkOutDistance: s.checkOutDistance === null ? null : Math.round(s.checkOutDistance),
    checkOutOffsite: s.checkOutOffsite,
    isOpen: s.checkOutAt === null,
  };
}

/**
 * How much this person owed on this day. A holiday, a full day of leave or a
 * non-working day owe nothing; a half day of leave owes half. Without this,
 * every approved absence would drag the completion rate down as if it were
 * time skipped.
 */
export function expectedMinutesFor(
  dateKey: string,
  context: DayContext = {},
  reference?: Date
): number {
  if (!isWorkingDay(dateKey) || isFutureDay(dateKey, reference)) return 0;
  if (context.holiday && !context.holiday.optional) return 0;
  if (context.leave) {
    const worked = Math.max(0, 1 - context.leave.portion);
    return Math.round(EXPECTED_WORK_MINUTES * worked);
  }
  return EXPECTED_WORK_MINUTES;
}

export function toDayView(
  dateKey: string,
  record: AttendanceRecord | null,
  context: DayContext = {}
): DayView {
  const holiday = context.holiday ?? null;
  const leave = context.leave ?? null;
  const regularization = context.regularization ?? null;

  const base = {
    date: dateKey,
    weekday: WEEKDAY_LABELS[dateKeyToDayDate(dateKey).getUTCDay()],
    isWorkingDay: isWorkingDay(dateKey),
    isFuture: isFutureDay(dateKey),
    expectedMinutes: expectedMinutesFor(dateKey, context),
    holiday,
    leave,
    regularization,
  };

  const sessions = record?.sessions ?? [];

  // A correction only speaks for a day nobody punched. If real sessions exist,
  // the verified record wins and the correction is shown alongside it.
  if (sessions.length === 0 && regularization) {
    const agg = deriveAggregates(dateKey, [
      {
        checkInAt: new Date(regularization.requestedIn),
        checkOutAt: new Date(regularization.requestedOut),
        durationMinutes: regularization.minutes,
      },
    ]);

    return {
      ...base,
      state: agg.status,
      firstCheckIn: regularization.requestedIn,
      lastCheckOut: regularization.requestedOut,
      workedMinutes: agg.workedMinutes,
      lateMinutes: agg.lateMinutes,
      withinGrace: agg.withinGrace,
      earlyLeaveMinutes: agg.earlyLeaveMinutes,
      overtimeMinutes: agg.overtimeMinutes,
      sessions: [],
      viaRegularization: true,
    };
  }

  if (sessions.length === 0 || !record) {
    // Nothing was worked. Which of the three "empty" days this is decides
    // whether it counts against anyone, so resolve it in priority order:
    // an approved absence outranks a holiday outranks a plain gap.
    const state: DayState =
      leave && leave.portion >= 1 ? "ON_LEAVE" : holiday ? "HOLIDAY" : "NO_RECORD";

    return {
      ...base,
      state,
      firstCheckIn: null,
      lastCheckOut: null,
      workedMinutes: 0,
      lateMinutes: 0,
      withinGrace: true,
      earlyLeaveMinutes: 0,
      overtimeMinutes: 0,
      sessions: [],
      viaRegularization: false,
    };
  }

  const open = sessions.some((s) => s.checkOutAt === null);

  return {
    ...base,
    state: open ? "IN_PROGRESS" : record.status,
    firstCheckIn: record.firstCheckIn?.toISOString() ?? null,
    lastCheckOut: record.lastCheckOut?.toISOString() ?? null,
    workedMinutes: record.workedMinutes,
    lateMinutes: record.lateMinutes,
    withinGrace: record.withinGrace,
    earlyLeaveMinutes: record.earlyLeaveMinutes,
    overtimeMinutes: record.overtimeMinutes,
    sessions: record.sessions.map(toSessionView),
    viaRegularization: false,
  };
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

export async function getDayRecord(
  userId: string,
  dateKey: string
): Promise<AttendanceRecord | null> {
  return prisma.attendance.findUnique({
    where: { userId_date: { userId, date: dateKeyToDayDate(dateKey) } },
    include: attendanceWithSessions,
  });
}

/* ------------------------------------------------------------------ */
/* Day context resolution                                              */
/* ------------------------------------------------------------------ */

const toDayHoliday = (h: HolidayView) => ({ name: h.name, optional: h.optional });

const toDayLeave = (l: LeaveDayInfo) => ({
  type: l.type,
  typeLabel: l.typeLabel,
  portion: l.portion,
  halfDay: l.halfDay,
  reason: l.reason,
});

const toDayRegularization = (r: RegularizationInfo) => ({
  id: r.id,
  type: r.type,
  typeLabel: r.typeLabel,
  reason: r.reason,
  minutes: r.minutes,
  requestedIn: r.requestedIn.toISOString(),
  requestedOut: r.requestedOut.toISOString(),
});

/**
 * Resolves holidays, leave and corrections for one person over a range in
 * three queries, rather than three per day.
 */
export async function buildDayContexts(
  userId: string,
  fromKey: string,
  toKey: string
): Promise<Map<string, DayContext>> {
  const [holidays, leave, corrections] = await Promise.all([
    getHolidayMap(fromKey, toKey),
    getLeaveDayMap(userId, fromKey, toKey),
    getRegularizationMap(userId, fromKey, toKey),
  ]);

  const contexts = new Map<string, DayContext>();
  const keys = new Set([...holidays.keys(), ...leave.keys(), ...corrections.keys()]);

  for (const key of keys) {
    const holiday = holidays.get(key);
    const onLeave = leave.get(key);
    const correction = corrections.get(key);
    contexts.set(key, {
      holiday: holiday ? toDayHoliday(holiday) : null,
      leave: onLeave ? toDayLeave(onLeave) : null,
      regularization: correction ? toDayRegularization(correction) : null,
    });
  }

  return contexts;
}

export async function getTodayView(userId: string, now: Date = new Date()) {
  const dateKey = toDateKey(now);
  const [record, contexts] = await Promise.all([
    getDayRecord(userId, dateKey),
    buildDayContexts(userId, dateKey, dateKey),
  ]);
  return { dateKey, day: toDayView(dateKey, record, contexts.get(dateKey) ?? {}) };
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export type AttendanceFailure = {
  ok: false;
  status: number;
  error: string;
  code:
    | "no_office"
    | "outside_geofence"
    | "poor_accuracy"
    | "already_open"
    | "not_checked_in"
    | "future_day";
  meta?: Record<string, unknown>;
};

export type CheckInSuccess = {
  ok: true;
  day: DayView;
  distance: number;
  lateMinutes: number;
  withinGrace: boolean;
};

/**
 * Opens a work session. Rejected unless the supplied fix sits inside the active
 * office geofence — the check happens here, server-side, and cannot be skipped
 * by a modified client.
 */
export async function checkIn(params: {
  userId: string;
  fix: ParsedFix;
  now?: Date;
}): Promise<CheckInSuccess | AttendanceFailure> {
  const now = params.now ?? new Date();
  const dateKey = toDateKey(now);

  const office = await getActiveOffice();
  if (!office) {
    return {
      ok: false,
      status: 409,
      code: "no_office",
      error:
        "No office location has been configured yet. An admin must pin the office before anyone can check in.",
    };
  }

  const verdict = evaluateGeofence({
    fix: params.fix,
    office,
    maxAccuracyMeters: MAX_ACCURACY_METERS,
  });

  if (!verdict.allowed) {
    return {
      ok: false,
      status: 403,
      code: verdict.reason === "poor_accuracy" ? "poor_accuracy" : "outside_geofence",
      error: verdict.message ?? "Check-in is not allowed from this location.",
      meta: {
        distance: Math.round(verdict.distance),
        distanceLabel: verdict.distanceLabel,
        allowedRadius: office.radiusMeters,
        officeName: office.name,
      },
    };
  }

  const result = await prisma.$transaction(async (tx) => {
    const attendance = await tx.attendance.upsert({
      where: { userId_date: { userId: params.userId, date: dateKeyToDayDate(dateKey) } },
      create: { userId: params.userId, date: dateKeyToDayDate(dateKey) },
      update: {},
      include: attendanceWithSessions,
    });

    // Re-checked inside the transaction so two racing requests cannot both open
    // a session for the same user.
    const open = attendance.sessions.find((s) => s.checkOutAt === null);
    if (open) return { conflict: true as const };

    await tx.attendanceSession.create({
      data: {
        attendanceId: attendance.id,
        userId: params.userId,
        checkInAt: now,
        checkInLat: params.fix.latitude,
        checkInLng: params.fix.longitude,
        checkInAccuracy: params.fix.accuracy,
        checkInDistance: verdict.distance,
        officeLocationId: office.id,
      },
    });

    const updated = await syncAggregates(tx, attendance.id, dateKey);
    return { conflict: false as const, updated };
  });

  if (result.conflict) {
    return {
      ok: false,
      status: 409,
      code: "already_open",
      error: "You already have an open session. Check out before checking in again.",
    };
  }

  const day = toDayView(dateKey, result.updated);
  return {
    ok: true,
    day,
    distance: Math.round(verdict.distance),
    lateMinutes: day.lateMinutes,
    withinGrace: day.withinGrace,
  };
}

export type CheckOutSuccess = {
  ok: true;
  day: DayView;
  sessionMinutes: number;
  offsite: boolean;
  distance: number;
};

/**
 * Closes the open session. The geofence is recorded and flagged but not
 * enforced by default — someone who has already left the building still needs
 * to be able to close their day rather than leave it dangling.
 */
export async function checkOut(params: {
  userId: string;
  fix: ParsedFix;
  now?: Date;
}): Promise<CheckOutSuccess | AttendanceFailure> {
  const now = params.now ?? new Date();
  const dateKey = toDateKey(now);

  const office = await getActiveOffice();
  const verdict = office
    ? evaluateGeofence({
        fix: params.fix,
        office,
        maxAccuracyMeters: MAX_ACCURACY_METERS,
      })
    : null;

  const blocked = ENFORCE_GEOFENCE_ON_CHECKOUT && verdict !== null && !verdict.allowed;
  const exempt =
    blocked &&
    (
      await prisma.user.findUnique({
        where: { id: params.userId },
        select: { allowRemoteCheckout: true },
      })
    )?.allowRemoteCheckout === true;

  if (blocked && !exempt) {
    return {
      ok: false,
      status: 403,
      code: verdict.reason === "poor_accuracy" ? "poor_accuracy" : "outside_geofence",
      error: verdict.message ?? "Check-out is not allowed from this location.",
      meta: { distance: Math.round(verdict.distance) },
    };
  }

  // The open session may belong to yesterday if someone worked past midnight,
  // so search by open session rather than assuming today's record.
  const openSession = await prisma.attendanceSession.findFirst({
    where: { userId: params.userId, checkOutAt: null },
    orderBy: { checkInAt: "desc" },
    include: { attendance: true },
  });

  if (!openSession) {
    return {
      ok: false,
      status: 400,
      code: "not_checked_in",
      error: "You do not have an open session to check out of.",
    };
  }

  const sessionDateKey = dayDateToKey(openSession.attendance.date);
  const durationMinutes = minutesBetween(openSession.checkInAt, now);
  const offsite = verdict ? !verdict.allowed : false;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.attendanceSession.update({
      where: { id: openSession.id },
      data: {
        checkOutAt: now,
        durationMinutes,
        checkOutLat: params.fix.latitude,
        checkOutLng: params.fix.longitude,
        checkOutAccuracy: params.fix.accuracy,
        checkOutDistance: verdict?.distance ?? null,
        checkOutOffsite: offsite,
      },
    });

    return syncAggregates(tx, openSession.attendanceId, sessionDateKey);
  });

  return {
    ok: true,
    day: toDayView(sessionDateKey, updated),
    sessionMinutes: durationMinutes,
    offsite,
    distance: verdict ? Math.round(verdict.distance) : 0,
  };
}

/* ------------------------------------------------------------------ */
/* Weekly report                                                       */
/* ------------------------------------------------------------------ */

export interface WeeklySummary {
  totalWorkedMinutes: number;
  expectedMinutes: number;
  completionRate: number;
  daysPresent: number;
  daysLate: number;
  daysHalf: number;
  daysAbsent: number;
  /** Days covered by approved leave — never counted as absence. */
  daysOnLeave: number;
  /** Leave charged in the period, halves included. */
  leaveDaysCharged: number;
  /** Company holidays that fell on a working day. */
  daysHoliday: number;
  /** Days whose hours came from an approved correction. */
  daysRegularized: number;
  /** Working days the person was actually expected in — the rate denominator. */
  workingDaysElapsed: number;
  attendanceRate: number;
  punctualityRate: number;
  totalLateMinutes: number;
  totalOvertimeMinutes: number;
  totalEarlyLeaveMinutes: number;
  averageWorkedMinutes: number;
  averageCheckIn: string | null;
  averageCheckOut: string | null;
}

export interface WeeklyReport {
  weekStart: string;
  weekEnd: string;
  days: DayView[];
  summary: WeeklySummary;
}

/** Minutes since local midnight, used to average wall-clock times. */
function minutesSinceMidnight(instant: Date): number {
  const [h, m] = formatOfficeTime(instant, "HH:mm").split(":").map(Number);
  return h * 60 + m;
}

function formatClock(totalMinutes: number): string {
  const h24 = Math.floor(totalMinutes / 60) % 24;
  const m = Math.round(totalMinutes % 60);
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

const rate = (part: number, whole: number) =>
  whole <= 0 ? 0 : Math.round((part / whole) * 1000) / 10;

export function summariseWeek(days: DayView[]): WeeklySummary {
  let daysPresent = 0;
  let daysLate = 0;
  let daysHalf = 0;
  let daysAbsent = 0;
  let daysOnLeave = 0;
  let daysHoliday = 0;
  let daysRegularized = 0;
  let leaveDaysCharged = 0;
  let workingDaysElapsed = 0;
  let expectedMinutes = 0;
  let totalWorkedMinutes = 0;
  let totalLateMinutes = 0;
  let totalOvertimeMinutes = 0;
  let totalEarlyLeaveMinutes = 0;

  const checkInMinutes: number[] = [];
  const checkOutMinutes: number[] = [];

  for (const day of days) {
    totalWorkedMinutes += day.workedMinutes;
    totalLateMinutes += day.lateMinutes;
    totalOvertimeMinutes += day.overtimeMinutes;
    totalEarlyLeaveMinutes += day.earlyLeaveMinutes;
    expectedMinutes += day.expectedMinutes;

    if (day.firstCheckIn) checkInMinutes.push(minutesSinceMidnight(new Date(day.firstCheckIn)));
    if (day.lastCheckOut) checkOutMinutes.push(minutesSinceMidnight(new Date(day.lastCheckOut)));

    if (!day.isWorkingDay || day.isFuture) continue;

    if (day.leave) leaveDaysCharged += day.leave.portion;
    if (day.viaRegularization) daysRegularized += 1;

    // Days nobody was expected in are tallied separately and kept out of the
    // denominator entirely — counting a holiday as a missed day would make
    // every rate in the report a lie.
    if (day.state === "HOLIDAY") {
      daysHoliday += 1;
      continue;
    }
    if (day.state === "ON_LEAVE") {
      daysOnLeave += 1;
      continue;
    }

    workingDaysElapsed += 1;

    if (day.state === "NO_RECORD") {
      daysAbsent += 1;
    } else if (day.state === "HALF_DAY") {
      daysHalf += 1;
      if (!day.withinGrace) daysLate += 1;
    } else {
      daysPresent += 1;
      if (!day.withinGrace) daysLate += 1;
    }
  }

  const attended = daysPresent + daysHalf;
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  return {
    totalWorkedMinutes,
    expectedMinutes,
    completionRate: rate(totalWorkedMinutes, expectedMinutes),
    daysPresent,
    daysLate,
    daysHalf,
    daysAbsent,
    daysOnLeave,
    leaveDaysCharged: Math.round(leaveDaysCharged * 2) / 2,
    daysHoliday,
    daysRegularized,
    workingDaysElapsed,
    attendanceRate: rate(attended, workingDaysElapsed),
    punctualityRate: rate(attended - daysLate, attended),
    totalLateMinutes,
    totalOvertimeMinutes,
    totalEarlyLeaveMinutes,
    averageWorkedMinutes: attended > 0 ? Math.round(totalWorkedMinutes / attended) : 0,
    averageCheckIn: checkInMinutes.length ? formatClock(avg(checkInMinutes)) : null,
    averageCheckOut: checkOutMinutes.length ? formatClock(avg(checkOutMinutes)) : null,
  };
}

/**
 * Monday→Sunday report. Working days with no record are surfaced as absences
 * rather than silently omitted, which is the whole point of a weekly view.
 */
export async function getWeeklyReport(
  userId: string,
  referenceKey?: string
): Promise<WeeklyReport> {
  const anchor = referenceKey ?? toDateKey();
  const keys = weekKeys(anchor);
  const weekStart = keys[0];
  const weekEnd = keys[keys.length - 1];

  const [records, contexts] = await Promise.all([
    prisma.attendance.findMany({
      where: {
        userId,
        date: { gte: dateKeyToDayDate(weekStart), lte: dateKeyToDayDate(weekEnd) },
      },
      include: attendanceWithSessions,
      orderBy: { date: "asc" },
    }),
    buildDayContexts(userId, weekStart, weekEnd),
  ]);

  const byKey = new Map(records.map((r) => [dayDateToKey(r.date), r]));
  const days = keys.map((key) =>
    toDayView(key, byKey.get(key) ?? null, contexts.get(key) ?? {})
  );

  return { weekStart, weekEnd, days, summary: summariseWeek(days) };
}

export const previousWeekKey = (key: string) => addDaysToKey(startOfWeekKey(key), -7);
export const nextWeekKey = (key: string) => addDaysToKey(startOfWeekKey(key), 7);

/* ------------------------------------------------------------------ */
/* Team report (admin)                                                 */
/* ------------------------------------------------------------------ */

export interface TeamMemberWeek {
  userId: string;
  name: string | null;
  email: string;
  department: string | null;
  designation: string | null;
  summary: WeeklySummary;
  days: DayView[];
}

export async function getTeamWeeklyReport(referenceKey?: string): Promise<{
  weekStart: string;
  weekEnd: string;
  members: TeamMemberWeek[];
}> {
  const anchor = referenceKey ?? toDateKey();
  const keys = weekKeys(anchor);
  const weekStart = keys[0];
  const weekEnd = keys[keys.length - 1];

  // Five queries for the whole company for the whole week, regardless of head
  // count — never per user and never per day.
  const [users, records, holidays, leave, corrections] = await Promise.all([
    prisma.user.findMany({
      where: { active: true },
      select: { id: true, name: true, email: true, department: true, designation: true },
      orderBy: [{ name: "asc" }, { email: "asc" }],
    }),
    prisma.attendance.findMany({
      where: { date: { gte: dateKeyToDayDate(weekStart), lte: dateKeyToDayDate(weekEnd) } },
      include: attendanceWithSessions,
    }),
    getHolidayMap(weekStart, weekEnd),
    getTeamLeaveDayMap(weekStart, weekEnd),
    getTeamRegularizationMap(weekStart, weekEnd),
  ]);

  const byUser = new Map<string, Map<string, AttendanceRecord>>();
  for (const record of records) {
    const inner = byUser.get(record.userId) ?? new Map<string, AttendanceRecord>();
    inner.set(dayDateToKey(record.date), record);
    byUser.set(record.userId, inner);
  }

  const members = users.map((user) => {
    const inner = byUser.get(user.id);
    const days = keys.map((key) => {
      const holiday = holidays.get(key);
      const onLeave = leave.get(`${user.id}|${key}`);
      const correction = corrections.get(`${user.id}|${key}`);
      return toDayView(key, inner?.get(key) ?? null, {
        holiday: holiday ? toDayHoliday(holiday) : null,
        leave: onLeave ? toDayLeave(onLeave) : null,
        regularization: correction ? toDayRegularization(correction) : null,
      });
    });

    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      department: user.department,
      designation: user.designation,
      summary: summariseWeek(days),
      days,
    };
  });

  return { weekStart, weekEnd, members };
}
