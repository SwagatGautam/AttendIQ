"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "./AppShell";
import type { AbsentColleague, HolidayView, LeaveType } from "./types";
import { formatDateKey } from "@/lib/format";
import { IconChevronLeft, IconChevronRight, IconSun } from "./icons";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Skeleton } from "./ui";

interface CalendarEntry {
  userId: string;
  name: string | null;
  email: string;
  department: string | null;
  date: string;
  type: LeaveType;
  typeLabel: string;
  halfDay: "NONE" | "FIRST_HALF" | "SECOND_HALF";
  portion: number;
}

interface CalendarPayload {
  anchor: string;
  monthStart: string;
  monthEnd: string;
  entries: CalendarEntry[];
  holidays: HolidayView[];
  outToday: AbsentColleague[];
  viewerId: string;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function monthAnchor(offset = 0): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() + offset, 1));
  return d.toISOString().slice(0, 10);
}

function shiftMonth(anchor: string, months: number): string {
  const [y, m] = anchor.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 10);
}

/** The Monday-first grid covering a whole month, padded into full weeks. */
function monthGrid(anchor: string): string[] {
  const [y, m] = anchor.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));

  // getUTCDay is Sunday-based; shift so Monday starts the week.
  const lead = (first.getUTCDay() + 6) % 7;
  const start = new Date(first.getTime() - lead * 86_400_000);

  const cells: string[] = [];
  const total = Math.ceil((lead + last.getUTCDate()) / 7) * 7;
  for (let i = 0; i < total; i++) {
    cells.push(new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10));
  }
  return cells;
}

const TYPE_TONE: Record<LeaveType, string> = {
  ANNUAL: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
  SICK: "bg-amber-500/15 text-amber-300 border-amber-500/25",
  UNPAID: "bg-rose-500/15 text-rose-300 border-rose-500/25",
};

export default function CalendarClient({ isAdmin }: { isAdmin: boolean }) {
  const [anchor, setAnchor] = useState(() => monthAnchor());
  const [data, setData] = useState<CalendarPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (month: string) => {
    setLoading(true);
    const res = await fetch(`/api/leave/calendar?month=${month}`);
    if (res.ok) setData(await res.json());
    setLoading(false);
  }, []);

  useEffect(() => {
    load(anchor);
  }, [anchor, load]);

  const cells = useMemo(() => monthGrid(anchor), [anchor]);
  const monthKey = anchor.slice(0, 7);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();
    for (const entry of data?.entries ?? []) {
      const list = map.get(entry.date) ?? [];
      list.push(entry);
      map.set(entry.date, list);
    }
    return map;
  }, [data]);

  const holidayByDate = useMemo(
    () => new Map((data?.holidays ?? []).map((h) => [h.date, h])),
    [data]
  );

  const today = new Date().toISOString().slice(0, 10);
  const monthHolidays = (data?.holidays ?? []).filter((h) => h.date.startsWith(monthKey));

  return (
    <AppShell
      isAdmin={isAdmin}
      title="Calendar"
      subtitle="Who is off, and when — plus every company holiday."
      actions={
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => setAnchor(shiftMonth(anchor, -1))}>
            <IconChevronLeft size={16} />
          </Button>
          <span className="min-w-[110px] text-center font-sora text-[13px] text-zinc-200">
            {formatDateKey(anchor, "MMMM yyyy")}
          </span>
          <Button size="sm" variant="ghost" onClick={() => setAnchor(shiftMonth(anchor, 1))}>
            <IconChevronRight size={16} />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setAnchor(monthAnchor())} className="ml-1">
            Today
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-9">
          <Card padded={false}>
            <div className="grid grid-cols-7 border-b border-zinc-800/80">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="px-2 py-2 text-center text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-600"
                >
                  {day}
                </div>
              ))}
            </div>

            {loading && !data ? (
              <div className="p-4">
                <Skeleton className="h-[440px] w-full" />
              </div>
            ) : (
              <div className="grid grid-cols-7">
                {cells.map((date) => {
                  const inMonth = date.startsWith(monthKey);
                  const entries = byDate.get(date) ?? [];
                  const holiday = holidayByDate.get(date);
                  const dow = new Date(`${date}T00:00:00.000Z`).getUTCDay();
                  const weekend = dow === 0 || dow === 6;
                  const isToday = date === today;

                  return (
                    <div
                      key={date}
                      className={`min-h-[92px] border-b border-r border-zinc-800/60 p-1.5 last:border-r-0 ${
                        inMonth ? "" : "opacity-35"
                      } ${weekend ? "bg-zinc-950/60" : ""}`}
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <span
                          className={`inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1 font-mono-dm text-[11px] ${
                            isToday
                              ? "bg-emerald-500 font-semibold text-zinc-950"
                              : "text-zinc-500"
                          }`}
                        >
                          {Number(date.slice(8))}
                        </span>
                        {holiday && (
                          <IconSun size={12} className="shrink-0 text-teal-400" />
                        )}
                      </div>

                      {holiday && (
                        <p
                          className="mb-1 truncate rounded border border-teal-500/25 bg-teal-500/10 px-1 py-0.5 text-[10px] text-teal-300"
                          title={holiday.name}
                        >
                          {holiday.name}
                        </p>
                      )}

                      <div className="space-y-0.5">
                        {entries.slice(0, 3).map((entry) => (
                          <div
                            key={`${entry.userId}-${entry.date}`}
                            title={`${entry.name ?? entry.email} — ${entry.typeLabel}${
                              entry.portion < 1 ? " (half day)" : ""
                            }`}
                            className={`flex items-center gap-1 truncate rounded border px-1 py-0.5 text-[10px] ${
                              TYPE_TONE[entry.type]
                            }`}
                          >
                            <span className="truncate">
                              {(entry.name ?? entry.email).split(" ")[0]}
                            </span>
                            {entry.portion < 1 && <span className="shrink-0 opacity-70">½</span>}
                          </div>
                        ))}
                        {entries.length > 3 && (
                          <p className="px-1 text-[10px] text-zinc-600">
                            +{entries.length - 3} more.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <div className="mt-3 flex flex-wrap items-center gap-3 px-1 text-[11px] text-zinc-600">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm border border-emerald-500/25 bg-emerald-500/15" />
              Annual
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm border border-amber-500/25 bg-amber-500/15" />
              Sick
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm border border-rose-500/25 bg-rose-500/15" />
              Unpaid
            </span>
            <span className="flex items-center gap-1.5">
              <IconSun size={12} className="text-teal-400" />
              Company holiday
            </span>
            <span>½ marks a half day</span>
          </div>
        </div>

        <div className="space-y-4 xl:col-span-3">
          <Card padded={false}>
            <div className="border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Out today
              </h2>
            </div>
            {!data ? (
              <div className="p-4">
                <Skeleton className="h-16 w-full" />
              </div>
            ) : data.outToday.length === 0 ? (
              <EmptyState title="Everyone is in today." />
            ) : (
              <ul className="divide-y divide-zinc-800/60">
                {data.outToday.map((person) => (
                  <li key={person.userId} className="flex items-center gap-2.5 px-4 py-2.5">
                    <Avatar name={person.name} email={person.email} size={26} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] text-zinc-300">
                        {person.name ?? person.email}
                      </p>
                      <p className="truncate text-[11px] text-zinc-600">
                        {person.typeLabel}
                        {person.portion < 1 && " · half day"}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card padded={false}>
            <div className="border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Holidays this month
              </h2>
            </div>
            {monthHolidays.length === 0 ? (
              <EmptyState title="None this month." />
            ) : (
              <ul className="divide-y divide-zinc-800/60">
                {monthHolidays.map((holiday) => (
                  <li key={holiday.id} className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-[13px] text-zinc-200">
                        {holiday.name}
                      </p>
                      {holiday.optional && <Badge tone="neutral">Optional</Badge>}
                    </div>
                    <p className="text-[11px] text-zinc-600">
                      {formatDateKey(holiday.date, "EEEE, d MMM")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="This month" />
            <dl className="space-y-2 text-sm">
              <div className="flex items-baseline justify-between">
                <dt className="text-zinc-500">Leave days booked</dt>
                <dd className="font-mono-dm text-zinc-200">
                  {(data?.entries ?? []).filter((e) => e.date.startsWith(monthKey)).length}
                </dd>
              </div>
              <div className="flex items-baseline justify-between">
                <dt className="text-zinc-500">People affected</dt>
                <dd className="font-mono-dm text-zinc-200">
                  {
                    new Set(
                      (data?.entries ?? [])
                        .filter((e) => e.date.startsWith(monthKey))
                        .map((e) => e.userId)
                    ).size
                  }
                </dd>
              </div>
              <div className="flex items-baseline justify-between">
                <dt className="text-zinc-500">Company holidays</dt>
                <dd className="font-mono-dm text-zinc-200">{monthHolidays.length}</dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
