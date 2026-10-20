import type { DayState } from "@/lib/format";

/** Mirrors the payloads returned by the API routes. */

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
  type: LeaveType;
  typeLabel: string;
  portion: number;
  halfDay: HalfDaySlot;
  reason: string;
}

export interface DayRegularization {
  id: string;
  type: RegularizationType;
  typeLabel: string;
  reason: string;
  minutes: number;
  requestedIn: string;
  requestedOut: string;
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
  expectedMinutes: number;
  sessions: SessionView[];
  holiday: DayHoliday | null;
  leave: DayLeave | null;
  regularization: DayRegularization | null;
  viaRegularization: boolean;
}

export interface LeavePolicy {
  annualQuota: number;
  sickQuota: number;
  monthlyCap: number;
  unpaidExempt: boolean;
  yearStartMonth: number;
  maxBackdateDays: number;
  maxAdvanceDays: number;
  regularizationBackdateDays: number;
}

export interface Policy {
  timezone: string;
  workStart: string;
  workEnd: string;
  graceMinutes: number;
  graceCutoff: string;
  expectedWorkMinutes: number;
  halfDayMinutes: number;
  workingDays: number[];
  maxAccuracyMeters: number;
  leave: LeavePolicy;
}

export interface Office {
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface WeeklySummary {
  totalWorkedMinutes: number;
  expectedMinutes: number;
  completionRate: number;
  daysPresent: number;
  daysLate: number;
  daysHalf: number;
  daysAbsent: number;
  daysOnLeave: number;
  leaveDaysCharged: number;
  daysHoliday: number;
  daysRegularized: number;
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

export interface WeeklyReportPayload {
  weekStart: string;
  weekEnd: string;
  days: DayView[];
  summary: WeeklySummary;
  employee: { id: string; name: string | null; email: string };
  policy: Policy;
  isCurrentWeek: boolean;
  navigation: { previous: string; next: string | null };
}

export interface TodayPayload {
  date: string;
  day: DayView;
  policy: Policy;
  role: "ADMIN" | "EMPLOYEE";
  office: Office | null;
}

/* ------------------------------------------------------------------ */
/* Leave                                                               */
/* ------------------------------------------------------------------ */

export type LeaveType = "ANNUAL" | "SICK" | "UNPAID";
export type LeaveStatus = "APPROVED" | "CANCELLED";
export type HalfDaySlot = "NONE" | "FIRST_HALF" | "SECOND_HALF";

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
  currentMonth: MonthBucket;
  months: MonthBucket[];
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
  cancellable: boolean;
  dates: string[];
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
  returnsOn: string;
}

/* ------------------------------------------------------------------ */
/* Corrections                                                         */
/* ------------------------------------------------------------------ */

export type RegularizationType = "MISSED_PUNCH" | "WORK_FROM_HOME" | "ON_DUTY";

export interface RegularizationView {
  id: string;
  date: string;
  type: RegularizationType;
  typeLabel: string;
  status: "APPROVED" | "CANCELLED";
  requestedIn: string;
  requestedOut: string;
  minutes: number;
  reason: string;
  appliedAt: string;
  cancellable: boolean;
}

/* ------------------------------------------------------------------ */
/* Calendar & people                                                   */
/* ------------------------------------------------------------------ */

export interface HolidayView {
  id: string;
  date: string;
  name: string;
  description: string | null;
  optional: boolean;
  weekday: string;
  isPast: boolean;
}

export interface DirectoryPerson {
  id: string;
  name: string | null;
  email: string;
  role: "ADMIN" | "EMPLOYEE";
  active: boolean;
  employeeCode: string | null;
  department: string | null;
  designation: string | null;
  phone: string | null;
  joinedAt: string | null;
  dateOfBirth: string | null;
  managerId: string | null;
  managerName: string | null;
  tenureYears: number | null;
  reportCount: number;
}

export interface Celebration {
  userId: string;
  name: string | null;
  email: string;
  department: string | null;
  kind: "birthday" | "anniversary";
  date: string;
  daysAway: number;
  years: number | null;
}

export interface AnnouncementView {
  id: string;
  title: string;
  body: string;
  category: "GENERAL" | "POLICY" | "EVENT" | "URGENT";
  categoryLabel: string;
  pinned: boolean;
  expiresAt: string | null;
  authorName: string | null;
  createdAt: string;
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

export interface DashboardPayload {
  date: string;
  day: DayView;
  week: { weekStart: string; weekEnd: string; days: DayView[]; summary: WeeklySummary };
  policy: Policy;
  role: "ADMIN" | "EMPLOYEE";
  isAdmin: boolean;
  leaveBalance: LeaveBalance;
  whoIsOut: AbsentColleague[];
  nextHoliday: HolidayView | null;
  announcements: AnnouncementView[];
  celebrations: Celebration[];
  office: Office | null;
}

/* ------------------------------------------------------------------ */
/* Insights                                                            */
/* ------------------------------------------------------------------ */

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

export interface InsightsPayload {
  windowDays: number;
  from: string;
  to: string;
  today: {
    date: string;
    headcount: number;
    present: number;
    stillWorking: number;
    late: number;
    onLeave: number;
    absent: number;
    notYetIn: number;
    isWorkingDay: boolean;
    holiday: HolidayView | null;
    attendanceRate: number;
  };
  nextHoliday: HolidayView | null;
  summary: WeeklySummary;
  trend: TrendPoint[];
  departments: DepartmentStat[];
  punctuality: { label: string; count: number; tone: "good" | "warn" | "bad" }[];
  leave: {
    yearLabel: string;
    byType: { type: LeaveType; label: string; days: number }[];
    totalDays: number;
    topTakers: PersonStat[];
  };
  mostOvertime: PersonStat[];
  mostLate: PersonStat[];
  chronicAbsence: PersonStat[];
  policy: Policy;
}

export interface TeamMemberWeek {
  userId: string;
  name: string | null;
  email: string;
  department: string | null;
  designation: string | null;
  summary: WeeklySummary;
  days: DayView[];
}
