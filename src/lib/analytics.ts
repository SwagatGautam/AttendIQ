/**
 * Org-wide analytics for admins.
 *
 * Everything here is derived from the same `toDayView` the individual reports
 * use, so a number on the insights page can never disagree with the number on
 * someone's own weekly report. The window is loaded in a fixed number of
 * queries and folded in memory — right for a company that fits in one office,
 * and the place to add SQL aggregation if that ever stops being true.
 */

import { LeaveStatus, LeaveType, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { EXPECTED_WORK_MINUTES, GRACE_MINUTES, WORK_START } from "./config";
import { getHolidayMap, getNextHoliday, type HolidayView } from "./holidays";
import { getTeamLeaveDayMap, LEAVE_TYPE_LABELS } from "./leave";
import { getTeamRegularizationMap } from "./regularization";
import {
  summariseWeek,
  toDayView,
  type DayView,
  type WeeklySummary,
} from "./attendance";
import {
  addDaysToKey,
  dateKeyToDayDate,
  dateKeysBetween,
  dayDateToKey,
  formatOfficeTime,
  isWorkingDay,
  leaveYearBounds,
  toDateKey,
} from "./time";

export interface TodaySnapshot {
  date: string;
  headcount: number;
  /** Anyone with at least one session today. */
  present: number;
  stillWorking: number;
  late: number;
  onLeave: number;
  absent: number;
  notYetIn: number;
  isWorkingDay: boolean;
  holiday: HolidayView | null;
  attendanceRate: number;
}

export interface TrendPoint {
  date: string;
  weekday: string;
  isWorkingDay: boolean;
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  attendanceRate: number;
  averageWorkedMinutes: number;
}

export interface DepartmentStat {
  name: string;
  headcount: number;
  attendanceRate: number;
  punctualityRate: number;
  averageWorkedMinutes: number;
  leaveDays: number;
}

export interface PersonStat {
  userId: string;
  name: string | null;
  email: string;
  department: string | null;
  value: number;
}

export interface PunctualityBucket {
  label: string;
  count: number;
  tone: "good" | "warn" | "bad";
}

export interface OrgOverview {
  windowDays: number;
  from: string;
  to: string;
  today: TodaySnapshot;
  nextHoliday: HolidayView | null;
  summary: WeeklySummary;
  trend: TrendPoint[];
  departments: DepartmentStat[];
  punctuality: PunctualityBucket[];
  leave: {
    yearLabel: string;
    byType: { type: LeaveType; label: string; days: number }[];
    totalDays: number;
    topTakers: PersonStat[];
  };
  mostOvertime: PersonStat[];
  mostLate: PersonStat[];
  chronicAbsence: PersonStat[];
}

const attendanceWithSessions = {
  sessions: { orderBy: { checkInAt: "asc" } },
} satisfies Prisma.AttendanceInclude;

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Minutes past the scheduled start that an arrival landed. */
function arrivalDelay(day: DayView): number | null {
  if (!day.firstCheckIn) return null;
  const [h, m] = formatOfficeTime(new Date(day.firstCheckIn), "HH:mm").split(":").map(Number);
  return h * 60 + m - (WORK_START.hour * 60 + WORK_START.minute);
}

const top = (rows: PersonStat[], n = 5) =>
  rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value).slice(0, n);

export async function getOrgOverview(windowDays = 30): Promise<OrgOverview> {
  const today = toDateKey();
  const from = addDaysToKey(today, -(windowDays - 1));
  const keys = dateKeysBetween(from, today);
  const leaveYear = leaveYearBounds(today);

  const [users, records, holidays, leaveMap, corrections, nextHoliday, leaveRows] =
    await Promise.all([
      prisma.user.findMany({
        where: { active: true },
        select: { id: true, name: true, email: true, department: true },
        orderBy: [{ name: "asc" }],
      }),
      prisma.attendance.findMany({
        where: { date: { gte: dateKeyToDayDate(from), lte: dateKeyToDayDate(today) } },
        include: attendanceWithSessions,
      }),
      getHolidayMap(from, today),
      getTeamLeaveDayMap(from, today),
      getTeamRegularizationMap(from, today),
      getNextHoliday(),
      prisma.leaveDay.findMany({
        where: {
          date: {
            gte: dateKeyToDayDate(leaveYear.startKey),
            lte: dateKeyToDayDate(leaveYear.endKey),
          },
          request: { status: LeaveStatus.APPROVED },
          user: { active: true },
        },
        select: {
          userId: true,
          portion: true,
          request: { select: { type: true } },
          user: { select: { name: true, email: true, department: true } },
        },
      }),
    ]);

  const byUserDate = new Map<string, (typeof records)[number]>();
  for (const record of records) {
    byUserDate.set(`${record.userId}|${dayDateToKey(record.date)}`, record);
  }

  // One DayView grid: users × days. Every figure below is folded out of this.
  const grid = new Map<string, DayView[]>();
  for (const user of users) {
    grid.set(
      user.id,
      keys.map((key) => {
        const holiday = holidays.get(key);
        const onLeave = leaveMap.get(`${user.id}|${key}`);
        const correction = corrections.get(`${user.id}|${key}`);
        return toDayView(key, byUserDate.get(`${user.id}|${key}`) ?? null, {
          holiday: holiday ? { name: holiday.name, optional: holiday.optional } : null,
          leave: onLeave
            ? {
                type: onLeave.type,
                typeLabel: onLeave.typeLabel,
                portion: onLeave.portion,
                halfDay: onLeave.halfDay,
                reason: onLeave.reason,
              }
            : null,
          regularization: correction
            ? {
                id: correction.id,
                type: correction.type,
                typeLabel: correction.typeLabel,
                reason: correction.reason,
                minutes: correction.minutes,
                requestedIn: correction.requestedIn.toISOString(),
                requestedOut: correction.requestedOut.toISOString(),
              }
            : null,
        });
      })
    );
  }

  const summaries = new Map<string, WeeklySummary>(
    users.map((u) => [u.id, summariseWeek(grid.get(u.id) ?? [])])
  );

  /* --- Today ------------------------------------------------------ */

  const todayIndex = keys.indexOf(today);
  const todayDays = users.map((u) => grid.get(u.id)![todayIndex]);
  const todayHoliday = holidays.get(today) ?? null;

  const present = todayDays.filter((d) => d.sessions.length > 0 || d.viaRegularization).length;
  const stillWorking = todayDays.filter((d) => d.state === "IN_PROGRESS").length;
  const onLeave = todayDays.filter((d) => d.leave).length;
  const late = todayDays.filter((d) => d.firstCheckIn && !d.withinGrace).length;
  const expectedIn = todayDays.filter(
    (d) => d.isWorkingDay && !d.holiday && d.state !== "ON_LEAVE"
  ).length;

  const todaySnapshot: TodaySnapshot = {
    date: today,
    headcount: users.length,
    present,
    stillWorking,
    late,
    onLeave,
    absent: Math.max(0, expectedIn - present),
    notYetIn: Math.max(0, expectedIn - present),
    isWorkingDay: isWorkingDay(today),
    holiday: todayHoliday,
    attendanceRate: expectedIn === 0 ? 0 : Math.round((present / expectedIn) * 1000) / 10,
  };

  /* --- Trend ------------------------------------------------------ */

  const trend: TrendPoint[] = keys.map((key, i) => {
    const column = users.map((u) => grid.get(u.id)![i]);
    const dayPresent = column.filter((d) => d.sessions.length > 0 || d.viaRegularization).length;
    const dayLeave = column.filter((d) => d.leave).length;
    const dayLate = column.filter((d) => d.firstCheckIn && !d.withinGrace).length;
    const expected = column.filter(
      (d) => d.isWorkingDay && !d.holiday && d.state !== "ON_LEAVE"
    ).length;
    const worked = column.reduce((sum, d) => sum + d.workedMinutes, 0);

    return {
      date: key,
      weekday: WEEKDAY_LABELS[dateKeyToDayDate(key).getUTCDay()],
      isWorkingDay: isWorkingDay(key) && !holidays.has(key),
      present: dayPresent,
      late: dayLate,
      absent: Math.max(0, expected - dayPresent),
      onLeave: dayLeave,
      attendanceRate: expected === 0 ? 0 : Math.round((dayPresent / expected) * 1000) / 10,
      averageWorkedMinutes: dayPresent === 0 ? 0 : Math.round(worked / dayPresent),
    };
  });

  /* --- Departments ------------------------------------------------ */

  const deptBuckets = new Map<string, WeeklySummary[]>();
  for (const user of users) {
    const key = user.department?.trim() || "Unassigned";
    const list = deptBuckets.get(key) ?? [];
    list.push(summaries.get(user.id)!);
    deptBuckets.set(key, list);
  }

  const mean = (xs: number[]) =>
    xs.length === 0 ? 0 : Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;

  const departments: DepartmentStat[] = [...deptBuckets.entries()]
    .map(([name, list]) => ({
      name,
      headcount: list.length,
      attendanceRate: mean(list.map((s) => s.attendanceRate)),
      punctualityRate: mean(list.map((s) => s.punctualityRate)),
      averageWorkedMinutes: Math.round(mean(list.map((s) => s.averageWorkedMinutes))),
      leaveDays: list.reduce((sum, s) => sum + s.leaveDaysCharged, 0),
    }))
    .sort((a, b) => b.headcount - a.headcount || a.name.localeCompare(b.name));

  /* --- Punctuality distribution ----------------------------------- */

  const delays: number[] = [];
  for (const user of users) {
    for (const day of grid.get(user.id) ?? []) {
      const delay = arrivalDelay(day);
      if (delay !== null) delays.push(delay);
    }
  }

  const punctuality: PunctualityBucket[] = [
    {
      label: `Before ${pad(WORK_START.hour)}:${pad(WORK_START.minute)}`,
      count: delays.filter((d) => d <= 0).length,
      tone: "good",
    },
    {
      label: `Within ${GRACE_MINUTES} min grace`,
      count: delays.filter((d) => d > 0 && d <= GRACE_MINUTES).length,
      tone: "good",
    },
    {
      label: `${GRACE_MINUTES}–30 min late`,
      count: delays.filter((d) => d > GRACE_MINUTES && d <= 30).length,
      tone: "warn",
    },
    {
      label: "30–60 min late",
      count: delays.filter((d) => d > 30 && d <= 60).length,
      tone: "warn",
    },
    {
      label: "Over an hour late",
      count: delays.filter((d) => d > 60).length,
      tone: "bad",
    },
  ];

  /* --- Leave ------------------------------------------------------ */

  const leaveByType = new Map<LeaveType, number>();
  const leaveByUser = new Map<string, PersonStat>();

  for (const row of leaveRows) {
    leaveByType.set(row.request.type, (leaveByType.get(row.request.type) ?? 0) + row.portion);
    const entry = leaveByUser.get(row.userId) ?? {
      userId: row.userId,
      name: row.user.name,
      email: row.user.email,
      department: row.user.department,
      value: 0,
    };
    entry.value += row.portion;
    leaveByUser.set(row.userId, entry);
  }

  /* --- Outliers --------------------------------------------------- */

  const personStat = (pick: (s: WeeklySummary) => number): PersonStat[] =>
    users.map((u) => ({
      userId: u.id,
      name: u.name,
      email: u.email,
      department: u.department,
      value: pick(summaries.get(u.id)!),
    }));

  const orgSummary = summariseWeek([...grid.values()].flat());

  return {
    windowDays,
    from,
    to: today,
    today: todaySnapshot,
    nextHoliday,
    summary: orgSummary,
    trend,
    departments,
    punctuality,
    leave: {
      yearLabel: leaveYear.label,
      byType: (Object.values(LeaveType) as LeaveType[]).map((type) => ({
        type,
        label: LEAVE_TYPE_LABELS[type],
        days: Math.round((leaveByType.get(type) ?? 0) * 2) / 2,
      })),
      totalDays:
        Math.round([...leaveByType.values()].reduce((a, b) => a + b, 0) * 2) / 2,
      topTakers: top([...leaveByUser.values()]),
    },
    mostOvertime: top(personStat((s) => s.totalOvertimeMinutes)),
    mostLate: top(personStat((s) => s.daysLate)),
    chronicAbsence: top(personStat((s) => s.daysAbsent)),
  };
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Expected minutes for a full day — exported so the UI can label targets. */
export const FULL_DAY_MINUTES = EXPECTED_WORK_MINUTES;
