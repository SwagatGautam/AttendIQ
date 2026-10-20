"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "./AppShell";
import { WeekStrip } from "./WeekStrip";
import type { Policy, TeamMemberWeek } from "./types";
import { formatDateKey, formatDuration, toHours } from "@/lib/format";
import { IconChevronLeft, IconChevronRight, IconDownload } from "./icons";
import { Avatar, Button, Card, Input, Select, Skeleton, StatTile } from "./ui";

interface TeamPayload {
  weekStart: string;
  weekEnd: string;
  members: TeamMemberWeek[];
  policy: Policy;
  navigation: { previous: string; next: string | null };
}

export default function TeamReportClient() {
  const [week, setWeek] = useState<string | null>(null);
  const [data, setData] = useState<TeamPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("all");

  const load = useCallback(async (anchor: string | null) => {
    setLoading(true);
    const res = await fetch(anchor ? `/api/reports/team?week=${anchor}` : "/api/reports/team");
    if (res.ok) setData(await res.json());
    setLoading(false);
  }, []);

  useEffect(() => {
    load(week);
  }, [week, load]);

  const departments = useMemo(() => {
    const set = new Set((data?.members ?? []).map((m) => m.department?.trim() || "Unassigned"));
    return [...set].sort();
  }, [data]);

  const members = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.members ?? []).filter((m) => {
      if (department !== "all" && (m.department?.trim() || "Unassigned") !== department) {
        return false;
      }
      if (!needle) return true;
      return [m.name, m.email, m.designation].filter(Boolean).some((f) =>
        f!.toLowerCase().includes(needle)
      );
    });
  }, [data, query, department]);

  // Company-level roll-up across whoever is currently in view.
  const totals = useMemo(() => {
    if (members.length === 0) return null;
    const sum = (pick: (m: TeamMemberWeek) => number) =>
      members.reduce((acc, m) => acc + pick(m), 0);
    const mean = (pick: (m: TeamMemberWeek) => number) =>
      Math.round((sum(pick) / members.length) * 10) / 10;

    return {
      worked: sum((m) => m.summary.totalWorkedMinutes),
      expected: sum((m) => m.summary.expectedMinutes),
      attendance: mean((m) => m.summary.attendanceRate),
      punctuality: mean((m) => m.summary.punctualityRate),
      late: sum((m) => m.summary.daysLate),
      absent: sum((m) => m.summary.daysAbsent),
      leave: sum((m) => m.summary.leaveDaysCharged),
    };
  }, [members]);

  return (
    <AppShell
      isAdmin
      title="Team"
      subtitle={
        data
          ? `${formatDateKey(data.weekStart, "d MMM")} – ${formatDateKey(data.weekEnd, "d MMM yyyy")} · ${data.members.length} people`
          : "Loading…"
      }
      timezone={data?.policy.timezone}
      actions={
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => data && setWeek(data.navigation.previous)}
            disabled={!data || loading}
            aria-label="Previous week"
          >
            <IconChevronLeft size={16} />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setWeek(null)} disabled={loading}>
            This week
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => data?.navigation.next && setWeek(data.navigation.next)}
            disabled={!data?.navigation.next || loading}
            aria-label="Next week"
          >
            <IconChevronRight size={16} />
          </Button>
        </div>
      }
    >
      {totals && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <StatTile
            label="Hours logged"
            value={toHours(totals.worked)}
            unit="h"
            hint={`of ${toHours(totals.expected)}h expected`}
          />
          <StatTile
            label="Avg attendance"
            value={totals.attendance}
            unit="%"
            hint={`across ${members.length} people`}
            tone={totals.attendance < 80 ? "warn" : "good"}
          />
          <StatTile
            label="Avg punctuality"
            value={totals.punctuality}
            unit="%"
            hint={`${totals.late} late arrivals`}
            tone={totals.punctuality < 80 ? "warn" : "default"}
          />
          <StatTile
            label="Leave taken"
            value={totals.leave}
            unit="d"
            hint="this week"
          />
          <StatTile
            label="Unaccounted"
            value={totals.absent}
            unit="d"
            hint="no record, no leave"
            tone={totals.absent > 0 ? "bad" : "good"}
          />
          <StatTile
            label="Headcount"
            value={members.length}
            hint={department === "all" ? "everyone" : department}
          />
        </div>
      )}

      <div className="mt-4 mb-3 flex flex-wrap items-center gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search people…"
          className="max-w-xs"
        />
        <Select
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          className="max-w-[200px]"
        >
          <option value="all">All departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </Select>
        <span className="text-xs text-zinc-600">{members.length} shown</span>
      </div>

      <Card padded={false}>
        {!data ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b border-zinc-800/80">
                  {[
                    "Employee",
                    "Week",
                    "Hours",
                    "Attendance",
                    "Punctuality",
                    "Late",
                    "Leave",
                    "Absent",
                    "",
                  ].map((h) => (
                    <th
                      key={h}
                      className="whitespace-nowrap px-3 py-2 text-left text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-600"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr
                    key={member.userId}
                    className="border-b border-zinc-800/40 transition-colors last:border-0 hover:bg-zinc-800/20"
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={member.name} email={member.email} size={28} />
                        <div className="min-w-0">
                          <p className="truncate text-[13px] text-zinc-200">
                            {member.name ?? member.email}
                          </p>
                          <p className="truncate text-[11px] text-zinc-600">
                            {member.designation ?? member.email}
                            {member.department && ` · ${member.department}`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="w-36 px-3 py-2">
                      <WeekStrip days={member.days} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono-dm text-xs text-zinc-200">
                      {toHours(member.summary.totalWorkedMinutes)}h
                      <span className="text-zinc-600">
                        {" "}
                        / {toHours(member.summary.expectedMinutes)}h
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono-dm text-xs">
                      <RateCell value={member.summary.attendanceRate} />
                    </td>
                    <td className="px-3 py-2 font-mono-dm text-xs">
                      <RateCell value={member.summary.punctualityRate} />
                    </td>
                    <td className="px-3 py-2 font-mono-dm text-xs text-zinc-400">
                      {member.summary.daysLate || <span className="text-zinc-700">—</span>}
                      {member.summary.totalLateMinutes > 0 && (
                        <span className="text-[11px] text-zinc-600">
                          {" "}
                          ({formatDuration(member.summary.totalLateMinutes)})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono-dm text-xs text-indigo-300">
                      {member.summary.leaveDaysCharged || <span className="text-zinc-700">—</span>}
                    </td>
                    <td className="px-3 py-2 font-mono-dm text-xs">
                      {member.summary.daysAbsent ? (
                        <span className="text-rose-400">{member.summary.daysAbsent}</span>
                      ) : (
                        <span className="text-zinc-700">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <a
                        href={`/api/reports/weekly/export?userId=${member.userId}&week=${data.weekStart}`}
                        className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300"
                      >
                        <IconDownload size={13} />
                        CSV
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </AppShell>
  );
}

function RateCell({ value }: { value: number }) {
  const tone = value >= 90 ? "text-emerald-400" : value >= 70 ? "text-amber-400" : "text-rose-400";
  return <span className={tone}>{value}%</span>;
}
