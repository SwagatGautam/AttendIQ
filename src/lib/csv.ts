import type { DayView, WeeklyReport } from "./attendance";
import { formatOfficeTime } from "./time";
import { WORK_END_LABEL, WORK_START_LABEL, GRACE_MINUTES, TIMEZONE } from "./config";

/** Escapes a value for CSV, guarding against formula injection in spreadsheets. */
function cell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

const row = (values: Array<string | number | null | undefined>) => values.map(cell).join(",");

const hours = (minutes: number) => (minutes / 60).toFixed(2);

const time = (iso: string | null) => (iso ? formatOfficeTime(new Date(iso), "HH:mm") : "");

function dayLabel(day: DayView): string {
  if (day.state === "ON_LEAVE") return "ON LEAVE";
  if (day.state === "HOLIDAY") return "HOLIDAY";
  // A half day of leave does not take the whole day, so the day keeps whatever
  // state the work put it in — but it must not read as a plain empty day.
  if (day.isFuture) return day.leave ? "ON LEAVE (half)" : "UPCOMING";
  if (!day.isWorkingDay) return day.state === "NO_RECORD" ? "WEEKEND" : "WEEKEND (worked)";
  if (day.state === "NO_RECORD") return "ABSENT";
  if (day.state === "IN_PROGRESS") return "IN PROGRESS";
  return day.state.replace("_", " ");
}

/** Renders a weekly report as a spreadsheet-ready CSV document. */
export function weeklyReportToCsv(
  report: WeeklyReport,
  employee: { name: string | null; email: string }
): string {
  const lines: string[] = [];

  lines.push(row(["AttendIQ — Weekly Attendance Report"]));
  lines.push(row(["Employee", employee.name ?? "—", "Email", employee.email]));
  lines.push(row(["Week", `${report.weekStart} to ${report.weekEnd}`, "Timezone", TIMEZONE]));
  lines.push(
    row([
      "Policy",
      `${WORK_START_LABEL}–${WORK_END_LABEL}`,
      "Grace",
      `${GRACE_MINUTES} min`,
    ])
  );
  lines.push("");

  lines.push(
    row([
      "Date",
      "Day",
      "Status",
      "First check-in",
      "Last check-out",
      "Worked (h)",
      "Late (min)",
      "Within grace",
      "Early leave (min)",
      "Overtime (min)",
      "Expected (h)",
      "Sessions",
      "Leave",
      "Holiday",
      "Correction",
    ])
  );

  for (const day of report.days) {
    lines.push(
      row([
        day.date,
        day.weekday,
        dayLabel(day),
        time(day.firstCheckIn),
        time(day.lastCheckOut),
        hours(day.workedMinutes),
        day.lateMinutes,
        day.state === "NO_RECORD" ? "" : day.withinGrace ? "Yes" : "No",
        day.earlyLeaveMinutes,
        day.overtimeMinutes,
        hours(day.expectedMinutes),
        day.sessions.length,
        day.leave ? `${day.leave.typeLabel}${day.leave.portion < 1 ? " (half)" : ""}` : "",
        day.holiday?.name ?? "",
        // Marked explicitly: these hours were asserted, not geofence-verified.
        day.viaRegularization && day.regularization ? day.regularization.typeLabel : "",
      ])
    );
  }

  const s = report.summary;
  lines.push("");
  lines.push(row(["Summary"]));
  lines.push(row(["Total worked (h)", hours(s.totalWorkedMinutes)]));
  lines.push(row(["Expected (h)", hours(s.expectedMinutes)]));
  lines.push(row(["Completion rate (%)", s.completionRate]));
  lines.push(row(["Days present", s.daysPresent]));
  lines.push(row(["Half days", s.daysHalf]));
  lines.push(row(["Days absent", s.daysAbsent]));
  lines.push(row(["Days on leave", s.daysOnLeave]));
  lines.push(row(["Leave days charged", s.leaveDaysCharged]));
  lines.push(row(["Company holidays", s.daysHoliday]));
  lines.push(row(["Days regularized", s.daysRegularized]));
  lines.push(row(["Late arrivals", s.daysLate]));
  lines.push(row(["Attendance rate (%)", s.attendanceRate]));
  lines.push(row(["Punctuality rate (%)", s.punctualityRate]));
  lines.push(row(["Average check-in", s.averageCheckIn ?? "—"]));
  lines.push(row(["Average check-out", s.averageCheckOut ?? "—"]));
  lines.push(row(["Average day (h)", hours(s.averageWorkedMinutes)]));
  lines.push(row(["Total overtime (h)", hours(s.totalOvertimeMinutes)]));
  lines.push(row(["Total early leave (h)", hours(s.totalEarlyLeaveMinutes)]));

  lines.push("");
  lines.push(row(["Session detail"]));
  lines.push(row(["Date", "Check-in", "Check-out", "Duration (h)", "Check-in distance (m)", "Off-site check-out"]));
  for (const day of report.days) {
    for (const session of day.sessions) {
      lines.push(
        row([
          day.date,
          time(session.checkInAt),
          time(session.checkOutAt),
          session.durationMinutes === null ? "" : hours(session.durationMinutes),
          session.checkInDistance,
          session.checkOutOffsite ? "Yes" : "No",
        ])
      );
    }
  }

  return lines.join("\r\n");
}
