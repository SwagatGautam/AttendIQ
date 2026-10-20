"use client";

/**
 * Org-wide analytics.
 *
 * Chart colours are fixed, validated slots rather than ad-hoc picks: present /
 * on leave / absent keep the same hue everywhere, so filtering or reordering
 * never repaints a series. The three were checked against this dark surface for
 * lightness, chroma, colour-vision separation and contrast before use.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "./AppShell";
import type { InsightsPayload, PersonStat } from "./types";
import { formatDateKey, formatDuration, toHours } from "@/lib/format";
import { IconAlert, IconSun } from "./icons";
import {
  Avatar,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Segmented,
  Skeleton,
  StatTile,
} from "./ui";

/** Validated categorical slots for the dark chart surface. Do not re-pick. */
const SERIES = {
  present: "#059f77",
  leave: "#6366f1",
  absent: "#e11d48",
} as const;

const WINDOWS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
];

export default function InsightsClient() {
  const [data, setData] = useState<InsightsPayload | null>(null);
  const [days, setDays] = useState("30");
  const [view, setView] = useState<"chart" | "table">("chart");
  const [hovered, setHovered] = useState<number | null>(null);

  const load = useCallback(async (window: string) => {
    const res = await fetch(`/api/insights?days=${window}`);
    if (res.ok) setData(await res.json());
  }, []);

  useEffect(() => {
    load(days);
  }, [days, load]);

  const today = data?.today;

  // One shared scale for every column: the largest headcount in the window.
  const trendMax = useMemo(
    () =>
      Math.max(
        1,
        ...(data?.trend ?? []).map((p) => p.present + p.onLeave + p.absent)
      ),
    [data]
  );

  return (
    <AppShell
      isAdmin
      title="Insights"
      subtitle={
        data
          ? `${data.today.headcount} active people · ${formatDateKey(data.from, "d MMM")} – ${formatDateKey(data.to, "d MMM yyyy")}`
          : "Loading…"
      }
      timezone={data?.policy.timezone}
      actions={<Segmented options={WINDOWS} value={days} onChange={setDays} />}
    >
      {/* Today */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile
          label="In today"
          value={today ? today.present : null}
          hint={today ? `of ${today.headcount} people` : ""}
          tone="good"
        />
        <StatTile
          label="Still working"
          value={today ? today.stillWorking : null}
          hint="open sessions"
        />
        <StatTile
          label="Late today"
          value={today ? today.late : null}
          hint="past the grace window"
          tone={today && today.late > 0 ? "warn" : "default"}
        />
        <StatTile
          label="On leave"
          value={today ? today.onLeave : null}
          hint="approved absence"
        />
        <StatTile
          label="Unaccounted"
          value={today ? today.absent : null}
          hint="expected but not in"
          tone={today && today.absent > 0 ? "bad" : "default"}
        />
        <StatTile
          label="Attendance"
          value={today ? (today.isWorkingDay && !today.holiday ? today.attendanceRate : null) : null}
          unit="%"
          hint={today && (!today.isWorkingDay || today.holiday) ? "not a working day" : "today"}
          // A rate of zero because nobody was due in is not a bad rate.
          tone={
            today && today.isWorkingDay && !today.holiday && today.attendanceRate < 80
              ? "warn"
              : "good"
          }
        />
      </div>

      {today?.holiday ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-teal-500/25 bg-teal-500/[0.06] px-4 py-2.5 text-sm text-teal-200">
          <IconSun size={15} className="shrink-0" />
          Today is {today.holiday.name} — a company holiday, so today’s figures are expected to be
          empty.
        </div>
      ) : today && !today.isWorkingDay ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/40 px-4 py-2.5 text-sm text-zinc-400">
          <IconSun size={15} className="shrink-0 text-zinc-600" />
          Today is not a working day, so nobody is expected in. The figures below cover the last{" "}
          {days} days.
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* ---------------------------------------------------------- */}
        {/* Trend                                                       */}
        {/* ---------------------------------------------------------- */}
        <div className="xl:col-span-8">
          <Card>
            <CardHeader
              title="Daily attendance"
              hint={`Headcount by state over ${days} days`}
              action={
                <Segmented
                  options={[
                    { value: "chart", label: "Chart" },
                    { value: "table", label: "Table" },
                  ]}
                  value={view}
                  onChange={(v) => setView(v as "chart" | "table")}
                />
              }
            />

            {/* Legend: identity is never carried by colour alone. */}
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {(
                [
                  ["Present", SERIES.present],
                  ["On leave", SERIES.leave],
                  ["Absent", SERIES.absent],
                ] as const
              ).map(([label, color]) => (
                <span key={label} className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <span
                    className="h-2 w-2 rounded-[2px]"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                  {label}
                </span>
              ))}
              <span className="flex items-center gap-1.5 text-[11px] text-zinc-600">
                <span className="h-2 w-2 rounded-[2px] bg-zinc-800" aria-hidden="true" />
                Non-working
              </span>
            </div>

            {!data ? (
              <Skeleton className="h-56 w-full" />
            ) : view === "table" ? (
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-zinc-900">
                    <tr className="border-b border-zinc-800 text-left">
                      <Th>Date</Th>
                      <Th align="right">Present</Th>
                      <Th align="right">Leave</Th>
                      <Th align="right">Absent</Th>
                      <Th align="right">Rate</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.trend].reverse().map((point) => (
                      <tr key={point.date} className="border-b border-zinc-800/50">
                        <Td>
                          {formatDateKey(point.date, "EEE, d MMM")}
                          {!point.isWorkingDay && (
                            <span className="ml-1.5 text-[11px] text-zinc-600">off</span>
                          )}
                        </Td>
                        <Td align="right" mono>
                          {point.present}
                        </Td>
                        <Td align="right" mono>
                          {point.onLeave}
                        </Td>
                        <Td align="right" mono>
                          {point.absent}
                        </Td>
                        <Td align="right" mono>
                          {point.isWorkingDay ? `${point.attendanceRate}%` : "—"}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="relative">
                {/* Recessive gridlines behind the marks. */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-44">
                  {[0, 0.5, 1].map((f) => (
                    <div
                      key={f}
                      className="absolute inset-x-0 border-t border-zinc-800/50"
                      style={{ top: `${f * 100}%` }}
                    />
                  ))}
                </div>

                <div className="flex h-44 items-end gap-[2px]">
                  {data.trend.map((point, i) => {
                    const total = point.present + point.onLeave + point.absent;
                    const scale = (n: number) => (n / trendMax) * 100;
                    const dim = !point.isWorkingDay;

                    return (
                      <button
                        key={point.date}
                        type="button"
                        onMouseEnter={() => setHovered(i)}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => setHovered(i)}
                        onBlur={() => setHovered(null)}
                        className="group relative flex h-full flex-1 flex-col justify-end"
                        aria-label={`${point.date}: ${point.present} present, ${point.onLeave} on leave, ${point.absent} absent`}
                      >
                        {dim && total === 0 ? (
                          <span className="h-[3px] w-full rounded-[2px] bg-zinc-800" />
                        ) : (
                          <span className="flex w-full flex-col-reverse gap-[2px]">
                            {point.present > 0 && (
                              <span
                                className="w-full rounded-b-[2px]"
                                style={{
                                  height: `${scale(point.present)}%`,
                                  backgroundColor: SERIES.present,
                                  opacity: dim ? 0.45 : 1,
                                }}
                              />
                            )}
                            {point.onLeave > 0 && (
                              <span
                                className="w-full"
                                style={{
                                  height: `${scale(point.onLeave)}%`,
                                  backgroundColor: SERIES.leave,
                                  opacity: dim ? 0.45 : 1,
                                }}
                              />
                            )}
                            {point.absent > 0 && (
                              <span
                                className="w-full rounded-t-[4px]"
                                style={{
                                  height: `${scale(point.absent)}%`,
                                  backgroundColor: SERIES.absent,
                                  opacity: dim ? 0.45 : 1,
                                }}
                              />
                            )}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Sparse axis labels — one per week, never one per bar. */}
                <div className="mt-1.5 flex gap-[2px]">
                  {data.trend.map((point, i) => (
                    <span
                      key={point.date}
                      className="flex-1 text-center font-mono-dm text-[9px] text-zinc-700"
                    >
                      {i % Math.ceil(data.trend.length / 8) === 0
                        ? formatDateKey(point.date, "d/M")
                        : ""}
                    </span>
                  ))}
                </div>

                {hovered !== null && data.trend[hovered] && (
                  <div className="pointer-events-none absolute -top-1 left-1/2 z-10 w-max -translate-x-1/2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs shadow-xl">
                    <p className="mb-1 font-medium text-zinc-200">
                      {formatDateKey(data.trend[hovered].date, "EEEE, d MMM")}
                      {!data.trend[hovered].isWorkingDay && (
                        <span className="ml-1.5 text-[11px] text-zinc-500">non-working</span>
                      )}
                    </p>
                    <TooltipRow color={SERIES.present} label="Present" value={data.trend[hovered].present} />
                    <TooltipRow color={SERIES.leave} label="On leave" value={data.trend[hovered].onLeave} />
                    <TooltipRow color={SERIES.absent} label="Absent" value={data.trend[hovered].absent} />
                    <p className="mt-1 border-t border-zinc-800 pt-1 text-[11px] text-zinc-500">
                      Avg {formatDuration(data.trend[hovered].averageWorkedMinutes)} worked
                    </p>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>

        {/* ---------------------------------------------------------- */}
        {/* Punctuality                                                 */}
        {/* ---------------------------------------------------------- */}
        <div className="xl:col-span-4">
          <Card className="h-full">
            <CardHeader title="Arrival spread" hint="Every check-in in the window" />
            {!data ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <ul className="space-y-2.5">
                {(() => {
                  const max = Math.max(1, ...data.punctuality.map((b) => b.count));
                  const total = data.punctuality.reduce((sum, b) => sum + b.count, 0);
                  const fill = { good: SERIES.present, warn: "#c98500", bad: SERIES.absent };

                  return data.punctuality.map((bucket) => (
                    <li key={bucket.label}>
                      <div className="mb-1 flex items-baseline justify-between gap-2">
                        <span className="truncate text-xs text-zinc-400">{bucket.label}</span>
                        <span className="shrink-0 font-mono-dm text-xs text-zinc-500">
                          {bucket.count}
                          {total > 0 && (
                            <span className="text-zinc-700">
                              {" "}
                              ({Math.round((bucket.count / total) * 100)}%)
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800/60">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${(bucket.count / max) * 100}%`,
                            backgroundColor: fill[bucket.tone],
                          }}
                        />
                      </div>
                    </li>
                  ));
                })()}
              </ul>
            )}
          </Card>
        </div>

        {/* ---------------------------------------------------------- */}
        {/* Departments                                                 */}
        {/* ---------------------------------------------------------- */}
        <div className="xl:col-span-7">
          <Card padded={false} className="h-full">
            <div className="border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                By department
              </h2>
            </div>
            {!data ? (
              <div className="p-4">
                <Skeleton className="h-40 w-full" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-800/80 text-left">
                      <Th>Department</Th>
                      <Th align="right">People</Th>
                      <Th>Attendance</Th>
                      <Th align="right">Punctual</Th>
                      <Th align="right">Avg day</Th>
                      <Th align="right">Leave</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.departments.map((dept) => (
                      <tr key={dept.name} className="border-b border-zinc-800/40 last:border-0">
                        <Td>{dept.name}</Td>
                        <Td align="right" mono>
                          {dept.headcount}
                        </Td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-zinc-800/60">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.min(100, dept.attendanceRate)}%`,
                                  backgroundColor: SERIES.present,
                                }}
                              />
                            </div>
                            <span className="font-mono-dm text-xs text-zinc-400">
                              {dept.attendanceRate}%
                            </span>
                          </div>
                        </td>
                        <Td align="right" mono>
                          {dept.punctualityRate}%
                        </Td>
                        <Td align="right" mono>
                          {toHours(dept.averageWorkedMinutes)}h
                        </Td>
                        <Td align="right" mono>
                          {dept.leaveDays}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        {/* ---------------------------------------------------------- */}
        {/* Leave + outliers                                            */}
        {/* ---------------------------------------------------------- */}
        <div className="space-y-4 xl:col-span-5">
          <Card>
            <CardHeader
              title="Leave taken"
              hint={data ? `Leave year ${data.leave.yearLabel}` : undefined}
            />
            {!data ? (
              <Skeleton className="h-24 w-full" />
            ) : (
              <>
                <div className="mb-3 grid grid-cols-3 gap-3">
                  {data.leave.byType.map((entry) => (
                    <div key={entry.type}>
                      <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-600">
                        {entry.label.replace(" leave", "")}
                      </p>
                      <p className="font-mono-dm text-xl text-zinc-100">{entry.days}</p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-zinc-600">
                  {data.leave.totalDays} days booked company-wide this leave year.
                </p>
              </>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <RankCard
              title="Most late arrivals"
              rows={data?.mostLate ?? null}
              suffix="days"
              tone="warn"
            />
            <RankCard
              title="Unaccounted days"
              rows={data?.chronicAbsence ?? null}
              suffix="days"
              tone="bad"
            />
          </div>

          <RankCard
            title="Most overtime"
            rows={data?.mostOvertime ?? null}
            format={(v) => formatDuration(v)}
            tone="good"
          />
        </div>
      </div>
    </AppShell>
  );
}

/* ------------------------------------------------------------------ */

function TooltipRow({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <p className="flex items-center gap-1.5 text-[11px] text-zinc-400">
      <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: color }} />
      {label}
      <span className="ml-auto pl-3 font-mono-dm text-zinc-200">{value}</span>
    </p>
  );
}

function RankCard({
  title,
  rows,
  suffix,
  format,
  tone,
}: {
  title: string;
  rows: PersonStat[] | null;
  suffix?: string;
  format?: (value: number) => string;
  tone: "good" | "warn" | "bad";
}) {
  return (
    <Card padded={false}>
      <div className="border-b border-zinc-800/80 px-4 py-2.5">
        <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
          {title}
        </h2>
      </div>
      {!rows ? (
        <div className="p-4">
          <Skeleton className="h-16 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<IconAlert size={18} />} title="Nothing to flag." />
      ) : (
        <ul className="divide-y divide-zinc-800/60">
          {rows.map((row) => (
            <li key={row.userId} className="flex items-center gap-2.5 px-4 py-2">
              <Avatar name={row.name} email={row.email} size={24} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] text-zinc-300">{row.name ?? row.email}</p>
                {row.department && (
                  <p className="truncate text-[11px] text-zinc-600">{row.department}</p>
                )}
              </div>
              <Badge tone={tone}>
                {format ? format(row.value) : `${row.value}${suffix ? ` ${suffix}` : ""}`}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Th({
  children,
  align = "left",
}: {
  children: React.ReactNode;
  align?: "left" | "right";
}) {
  return (
    <th
      className={`px-3 py-2 text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-600 ${
        align === "right" ? "text-right" : "text-left"
      }`}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  align = "left",
  mono = false,
}: {
  children: React.ReactNode;
  align?: "left" | "right";
  mono?: boolean;
}) {
  return (
    <td
      className={`px-3 py-2 text-zinc-300 ${align === "right" ? "text-right" : ""} ${
        mono ? "font-mono-dm text-xs" : "text-[13px]"
      }`}
    >
      {children}
    </td>
  );
}
