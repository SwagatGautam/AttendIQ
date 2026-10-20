"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "./AppShell";
import { StatusPill } from "./StatusPill";
import { WeeklyChart } from "./WeeklyChart";
import type { WeeklyReportPayload } from "./types";
import { formatDateKey, formatDuration, formatTimeIn, toHours } from "@/lib/format";
import { IconChevronLeft, IconChevronRight, IconDownload } from "./icons";
import { Badge, Button, Card, CardHeader, Skeleton, StatTile } from "./ui";

export default function WeeklyReportClient({ isAdmin }: { isAdmin: boolean }) {
  const [week, setWeek] = useState<string | null>(null);
  const [report, setReport] = useState<WeeklyReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (anchor: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const url = anchor ? `/api/reports/weekly?week=${anchor}` : "/api/reports/weekly";
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not load the report.");
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the report.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(week);
  }, [week, load]);

  const summary = report?.summary;
  const policy = report?.policy;

  return (
    <AppShell
      isAdmin={isAdmin}
      title="My week"
      subtitle={
        report ? (
          <span>
            {formatDateKey(report.weekStart, "d MMM")} –{" "}
            {formatDateKey(report.weekEnd, "d MMM yyyy")}
            {report.isCurrentWeek && <span className="text-emerald-400"> · current week</span>}
          </span>
        ) : (
          "Loading…"
        )
      }
      timezone={policy?.timezone}
      actions={
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => report && setWeek(report.navigation.previous)}
            disabled={!report || loading}
            aria-label="Previous week"
          >
            <IconChevronLeft size={16} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setWeek(null)}
            disabled={loading || report?.isCurrentWeek}
          >
            This week
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => report?.navigation.next && setWeek(report.navigation.next)}
            disabled={!report?.navigation.next || loading}
            aria-label="Next week"
          >
            <IconChevronRight size={16} />
          </Button>
          <a
            href={`/api/reports/weekly/export${report ? `?week=${report.weekStart}` : ""}`}
            className="ml-1 inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-400 transition-colors hover:bg-emerald-500/20"
          >
            <IconDownload size={14} />
            CSV
          </a>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {!report ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-[76px] rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-56 w-full rounded-xl" />
        </div>
      ) : (
        summary &&
        policy && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <StatTile
                label="Hours worked"
                value={toHours(summary.totalWorkedMinutes)}
                unit="h"
                hint={`of ${toHours(summary.expectedMinutes)}h · ${summary.completionRate}%`}
              />
              <StatTile
                label="Attendance"
                value={summary.attendanceRate}
                unit="%"
                hint={`${summary.daysPresent} full · ${summary.daysHalf} half`}
                tone={summary.attendanceRate < 80 ? "warn" : "default"}
              />
              <StatTile
                label="Punctuality"
                value={summary.punctualityRate}
                unit="%"
                hint={`${summary.daysLate} late · ${formatDuration(summary.totalLateMinutes)}`}
                tone={summary.daysLate > 1 ? "warn" : "default"}
              />
              <StatTile
                label="Average day"
                value={toHours(summary.averageWorkedMinutes)}
                unit="h"
                hint={`in ${summary.averageCheckIn ?? "—"} · out ${summary.averageCheckOut ?? "—"}`}
              />
              <StatTile
                label="Overtime"
                value={toHours(summary.totalOvertimeMinutes)}
                unit="h"
                hint={`past ${policy.workEnd}`}
                tone={summary.totalOvertimeMinutes > 0 ? "good" : "default"}
              />
              <StatTile
                label="Absent"
                value={summary.daysAbsent}
                unit="d"
                hint={
                  summary.daysOnLeave > 0 || summary.daysHoliday > 0
                    ? `${summary.daysOnLeave} on leave · ${summary.daysHoliday} holiday`
                    : "unaccounted days"
                }
                tone={summary.daysAbsent > 0 ? "bad" : "good"}
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
              <div className="xl:col-span-7">
                <Card>
                  <CardHeader
                    title="Hours by day"
                    hint={`${policy.workStart}–${policy.workEnd} · ${policy.graceMinutes} min grace`}
                  />
                  <WeeklyChart days={report.days} expectedMinutes={policy.expectedWorkMinutes} />
                </Card>
              </div>

              <div className="xl:col-span-5">
                <Card className="h-full">
                  <CardHeader title="Where the week went" />
                  <dl className="divide-y divide-zinc-800/60 text-sm">
                    <SplitRow
                      label="Days present"
                      value={`${summary.daysPresent + summary.daysHalf} of ${summary.workingDaysElapsed}`}
                    />
                    <SplitRow label="Approved leave" value={`${summary.leaveDaysCharged} days`} />
                    <SplitRow label="Company holidays" value={`${summary.daysHoliday} days`} />
                    <SplitRow
                      label="Corrections applied"
                      value={`${summary.daysRegularized} days`}
                    />
                    <SplitRow
                      label="Early leaving"
                      value={formatDuration(summary.totalEarlyLeaveMinutes)}
                    />
                    <SplitRow
                      label="Late minutes"
                      value={formatDuration(summary.totalLateMinutes)}
                    />
                  </dl>
                </Card>
              </div>
            </div>

            <Card padded={false} className="mt-4">
              <div className="border-b border-zinc-800/80 px-4 py-2.5">
                <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                  Daily breakdown
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-sm">
                  <thead>
                    <tr className="border-b border-zinc-800/80">
                      {["Date", "Status", "First in", "Last out", "Worked", "Late", "Overtime", "Notes"].map(
                        (h) => (
                          <th
                            key={h}
                            className="whitespace-nowrap px-3 py-2 text-left text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-600"
                          >
                            {h}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {report.days.map((day) => (
                      <tr
                        key={day.date}
                        className={`border-b border-zinc-800/40 transition-colors last:border-0 hover:bg-zinc-800/20 ${
                          day.isWorkingDay ? "" : "opacity-55"
                        }`}
                      >
                        <td className="whitespace-nowrap px-3 py-2 text-[13px] text-zinc-300">
                          {formatDateKey(day.date, "EEE, d MMM")}
                        </td>
                        <td className="px-3 py-2">
                          <StatusPill
                            size="sm"
                            state={day.state}
                            isWorkingDay={day.isWorkingDay}
                            isFuture={day.isFuture}
                            lateMinutes={day.lateMinutes}
                            withinGrace={day.withinGrace}
                          />
                        </td>
                        <td className="px-3 py-2 font-mono-dm text-xs text-emerald-400/90">
                          {formatTimeIn(day.firstCheckIn, policy.timezone)}
                        </td>
                        <td className="px-3 py-2 font-mono-dm text-xs text-zinc-300">
                          {day.sessions.some((s) => s.isOpen) ? (
                            <span className="text-xs text-emerald-400">active</span>
                          ) : (
                            formatTimeIn(day.lastCheckOut, policy.timezone)
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono-dm text-xs text-zinc-300">
                          {formatDuration(day.workedMinutes)}
                        </td>
                        <td className="px-3 py-2 font-mono-dm text-xs">
                          {day.lateMinutes > 0 ? (
                            <span className={day.withinGrace ? "text-zinc-500" : "text-amber-400"}>
                              {day.lateMinutes}m{day.withinGrace ? " (grace)" : ""}
                            </span>
                          ) : (
                            <span className="text-zinc-700">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono-dm text-xs">
                          {day.overtimeMinutes > 0 ? (
                            <span className="text-emerald-400">
                              {formatDuration(day.overtimeMinutes)}
                            </span>
                          ) : (
                            <span className="text-zinc-700">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {day.holiday && <Badge tone="info">{day.holiday.name}</Badge>}
                            {day.leave && (
                              <Badge tone="violet" className="max-w-[180px] truncate">
                                {day.leave.typeLabel}
                                {day.leave.portion < 1 && " (½)"}
                              </Badge>
                            )}
                            {day.viaRegularization && day.regularization && (
                              <Badge tone="warn">{day.regularization.typeLabel}</Badge>
                            )}
                            {day.sessions.length > 1 && (
                              <span className="text-[11px] text-zinc-600">
                                {day.sessions.length} sessions
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )
      )}
    </AppShell>
  );
}

function SplitRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="font-mono-dm text-xs text-zinc-200">{value}</dd>
    </div>
  );
}
