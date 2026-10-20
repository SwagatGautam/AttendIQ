"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell, ShellBanner } from "./AppShell";
import { LiveTimer } from "./LiveTimer";
import { LocationCard } from "./LocationCard";
import { StatusPill } from "./StatusPill";
import { ToastHost, useToast } from "./Toast";
import { WeekStrip } from "./WeekStrip";
import type { AbsentColleague, DashboardPayload } from "./types";
import { formatDateKey, formatDuration, formatTimeIn, toHours } from "@/lib/format";
import { useLocation, LocationError } from "@/lib/useLocation";
import { IconCake, IconAward, IconMegaphone, IconPlane, IconSun, IconWrench } from "./icons";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Skeleton, StatTile } from "./ui";

export default function DashboardClient({
  isAdmin,
  displayName,
}: {
  isAdmin: boolean;
  displayName: string;
}) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<null | "in" | "out">(null);
  const { toast, showToast, dismiss } = useToast();

  const office = data?.office ?? null;
  const location = useLocation(office);
  const { refresh: refreshLocation } = location;

  const load = useCallback(async () => {
    const res = await fetch("/api/dashboard");
    if (res.ok) setData(await res.json());
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Ask for a position as soon as a geofence exists, so the button can say
  // where the user stands before they press it.
  useEffect(() => {
    if (!office) return;
    refreshLocation().catch(() => {
      /* surfaced inside LocationCard */
    });
  }, [office, refreshLocation]);

  const day = data?.day ?? null;
  const policy = data?.policy ?? null;
  const summary = data?.week.summary;
  const balance = data?.leaveBalance;

  const openSession = useMemo(() => day?.sessions.find((s) => s.isOpen) ?? null, [day]);

  const closedMinutes = useMemo(
    () =>
      day?.sessions.reduce((sum, s) => sum + (s.isOpen ? 0 : (s.durationMinutes ?? 0)), 0) ?? 0,
    [day]
  );

  const submit = useCallback(
    async (kind: "in" | "out") => {
      setBusy(kind);
      try {
        const fix = await refreshLocation();
        const res = await fetch(kind === "in" ? "/api/checkin" : "/api/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(fix),
        });
        const payload = await res.json();

        if (!res.ok) {
          showToast(payload.error ?? "That did not work. Please try again.", "error");
          return;
        }

        showToast(payload.message, kind === "in" ? "success" : "info");
        await load();
      } catch (err) {
        showToast(
          err instanceof LocationError
            ? err.message
            : "Could not reach the server. Check your connection and retry.",
          "error"
        );
      } finally {
        setBusy(null);
      }
    },
    [refreshLocation, showToast, load]
  );

  const onLeaveToday = day?.leave != null;
  const holidayToday = day?.holiday ?? null;

  const canCheckIn = office !== null && !openSession && busy === null && !loading;
  const canCheckOut = openSession !== null && busy === null;

  return (
    <AppShell
      isAdmin={isAdmin}
      title={`${greeting()}, ${displayName.split(" ")[0]}`}
      subtitle={
        data ? (
          <span>
            {formatDateKey(data.date, "EEEE, d MMMM yyyy")}
            {policy && (
              <>
                {" · "}
                <span className="font-mono-dm text-zinc-400">
                  {policy.workStart}–{policy.workEnd}
                </span>{" "}
                <span className="text-zinc-600">
                  ({policy.graceMinutes}m grace to {policy.graceCutoff})
                </span>
              </>
            )}
          </span>
        ) : (
          "Loading…"
        )
      }
      timezone={policy?.timezone}
      actions={
        <Button size="sm" variant="secondary" onClick={() => void load()}>
          Refresh
        </Button>
      }
      banner={
        holidayToday ? (
          <ShellBanner tone="info">
            Today is <strong className="font-semibold">{holidayToday.name}</strong> — a company
            holiday. Nothing is expected of you.
          </ShellBanner>
        ) : onLeaveToday ? (
          <ShellBanner tone="info">
            You are on {day!.leave!.typeLabel.toLowerCase()} today
            {day!.leave!.portion < 1 ? " for half the day" : ""}. Enjoy it.
          </ShellBanner>
        ) : null
      }
    >
      <ToastHost toast={toast} onDismiss={dismiss} />

      {/* Metrics row — the whole week in one glance, above the fold. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile
          label="Today"
          value={data ? toHours(day?.workedMinutes ?? 0) : null}
          unit="h"
          hint={policy ? `target ${toHours(policy.expectedWorkMinutes)}h` : ""}
          tone={openSession ? "good" : "default"}
        />
        <StatTile
          label="This week"
          value={summary ? toHours(summary.totalWorkedMinutes) : null}
          unit="h"
          hint={summary ? `of ${toHours(summary.expectedMinutes)}h expected` : ""}
        />
        <StatTile
          label="Attendance"
          value={summary ? summary.attendanceRate : null}
          unit="%"
          hint={
            summary
              ? `${summary.daysPresent + summary.daysHalf}/${summary.workingDaysElapsed} days`
              : ""
          }
          tone={summary && summary.attendanceRate < 80 ? "warn" : "default"}
        />
        <StatTile
          label="Punctuality"
          value={summary ? summary.punctualityRate : null}
          unit="%"
          hint={summary ? `${summary.daysLate} late arrival${summary.daysLate === 1 ? "" : "s"}` : ""}
          tone={summary && summary.daysLate > 1 ? "warn" : "default"}
        />
        <StatTile
          label="Leave left"
          value={balance ? balance.pools.reduce((sum, p) => sum + p.remaining, 0) : null}
          unit="d"
          hint={balance ? `of ${balance.totalPaidQuota} in ${balance.yearLabel}` : ""}
          tone="default"
        />
        <StatTile
          label={balance ? balance.currentMonth.label.split(" ")[0] : "This month"}
          value={balance ? balance.currentMonth.remaining : null}
          unit="d"
          hint={balance ? `of ${balance.currentMonth.cap} monthly cap` : ""}
          tone={balance && balance.currentMonth.remaining === 0 ? "warn" : "default"}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* ---------------------------------------------------------- */}
        {/* Clock                                                       */}
        {/* ---------------------------------------------------------- */}
        <div className="space-y-4 xl:col-span-5">
          <Card>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              {day ? (
                <StatusPill
                  state={day.state}
                  isWorkingDay={day.isWorkingDay}
                  lateMinutes={day.lateMinutes}
                  withinGrace={day.withinGrace}
                />
              ) : (
                <Skeleton className="h-7 w-24 rounded-full" />
              )}

              <div className="flex gap-5 text-right">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">First in</p>
                  <p className="font-mono-dm text-sm text-zinc-300">
                    {policy && day ? formatTimeIn(day.firstCheckIn, policy.timezone) : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">Last out</p>
                  <p className="font-mono-dm text-sm text-zinc-300">
                    {policy && day ? formatTimeIn(day.lastCheckOut, policy.timezone) : "—"}
                  </p>
                </div>
              </div>
            </div>

            <p className="mb-1.5 text-[10px] uppercase tracking-[0.14em] text-zinc-500">
              {openSession ? "On the clock" : "Worked today"}
            </p>
            <LiveTimer baseMinutes={closedMinutes} runningSince={openSession?.checkInAt ?? null} />

            {day && policy && (
              <p className="mt-2 text-xs text-zinc-600">
                Target {formatDuration(policy.expectedWorkMinutes)}
                {day.overtimeMinutes > 0 && (
                  <span className="text-emerald-400">
                    {" · "}
                    {formatDuration(day.overtimeMinutes)} overtime
                  </span>
                )}
                {day.earlyLeaveMinutes > 0 && (
                  <span className="text-amber-400">
                    {" · left "}
                    {formatDuration(day.earlyLeaveMinutes)} early
                  </span>
                )}
              </p>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button
                variant="primary"
                size="lg"
                className="flex-1"
                onClick={() => submit("in")}
                disabled={!canCheckIn}
              >
                {busy === "in" ? "Verifying location…" : "Check in"}
              </Button>
              <Button
                variant="secondary"
                size="lg"
                className="flex-1"
                onClick={() => submit("out")}
                disabled={!canCheckOut}
              >
                {busy === "out" ? "Recording…" : "Check out"}
              </Button>
            </div>

            {location.inRange === false && !openSession && (
              <p className="mt-2.5 text-center text-xs text-amber-400/80">
                You appear to be outside the office. Check-in will be refused from here.
              </p>
            )}
          </Card>

          <LocationCard
            office={office}
            location={location}
            onRefresh={() => void refreshLocation().catch(() => {})}
            isAdmin={isAdmin}
          />

          {/* Today's sessions */}
          <Card padded={false}>
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Today’s sessions
              </h2>
              <span className="text-xs text-zinc-600">
                {day?.sessions.length ?? 0} {day?.sessions.length === 1 ? "entry" : "entries"}
              </span>
            </div>

            {!day || day.sessions.length === 0 ? (
              <EmptyState
                title={
                  onLeaveToday
                    ? "On leave — nothing to record."
                    : holidayToday
                      ? "Company holiday."
                      : "Nothing recorded yet today."
                }
                body={
                  onLeaveToday || holidayToday
                    ? undefined
                    : "Your check-in and check-out pairs will appear here."
                }
              />
            ) : (
              <ul className="divide-y divide-zinc-800/60">
                {day.sessions.map((session, index) => (
                  <li key={session.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span className="w-4 font-mono-dm text-xs text-zinc-600">{index + 1}</span>
                    <span className="font-mono-dm text-emerald-400">
                      {formatTimeIn(session.checkInAt, policy!.timezone)}
                    </span>
                    <span className="text-zinc-700">→</span>
                    {session.checkOutAt ? (
                      <span className="font-mono-dm text-zinc-300">
                        {formatTimeIn(session.checkOutAt, policy!.timezone)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                        <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-emerald-400" />
                        Active
                      </span>
                    )}
                    <span className="ml-auto flex items-center gap-2.5">
                      {session.checkOutOffsite && (
                        <Badge tone="warn">off-site out</Badge>
                      )}
                      <span className="font-mono-dm text-zinc-400">
                        {formatDuration(session.durationMinutes)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* ---------------------------------------------------------- */}
        {/* Week + leave                                                */}
        {/* ---------------------------------------------------------- */}
        <div className="space-y-4 xl:col-span-4">
          <Card>
            <CardHeader
              title="This week"
              hint={data ? `${formatDateKey(data.week.weekStart)} – ${formatDateKey(data.week.weekEnd)}` : undefined}
              action={
                <Link href="/reports" className="text-xs text-emerald-400 hover:text-emerald-300">
                  Full report →
                </Link>
              }
            />
            {data ? <WeekStrip days={data.week.days} /> : <Skeleton className="h-14 w-full" />}

            {summary && (
              <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-zinc-800/80 pt-3 text-center">
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.12em] text-zinc-600">Present</dt>
                  <dd className="font-mono-dm text-lg text-zinc-200">{summary.daysPresent}</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.12em] text-zinc-600">Leave</dt>
                  <dd className="font-mono-dm text-lg text-indigo-300">{summary.daysOnLeave}</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.12em] text-zinc-600">Absent</dt>
                  <dd
                    className={`font-mono-dm text-lg ${
                      summary.daysAbsent > 0 ? "text-rose-400" : "text-zinc-200"
                    }`}
                  >
                    {summary.daysAbsent}
                  </dd>
                </div>
              </dl>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Leave balance"
              hint={balance ? `Leave year ${balance.yearLabel}` : undefined}
              action={
                <Link href="/leave" className="text-xs text-emerald-400 hover:text-emerald-300">
                  Apply →
                </Link>
              }
            />

            {balance ? (
              <div className="space-y-3">
                {balance.pools.map((pool) => (
                  <QuotaBar
                    key={pool.type}
                    label={pool.label}
                    used={pool.used}
                    quota={pool.quota}
                    tone={pool.type === "SICK" ? "amber" : "emerald"}
                  />
                ))}
                <div className="border-t border-zinc-800/80 pt-3">
                  <QuotaBar
                    label={`${balance.currentMonth.label} cap`}
                    used={balance.currentMonth.used}
                    quota={balance.currentMonth.cap}
                    tone="sky"
                  />
                </div>
                {balance.unpaidUsed > 0 && (
                  <p className="text-xs text-zinc-600">
                    Plus {balance.unpaidUsed} unpaid day{balance.unpaidUsed === 1 ? "" : "s"} this
                    year.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            )}
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <Link href="/leave" className="block">
              <div className="flex h-full items-center gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-3 transition-colors hover:border-zinc-700 hover:bg-zinc-900/70">
                <IconPlane size={16} className="shrink-0 text-emerald-400" />
                <span className="text-[13px] text-zinc-300">Apply for leave</span>
              </div>
            </Link>
            <Link href="/corrections" className="block">
              <div className="flex h-full items-center gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-3 transition-colors hover:border-zinc-700 hover:bg-zinc-900/70">
                <IconWrench size={16} className="shrink-0 text-sky-400" />
                <span className="text-[13px] text-zinc-300">Fix a missed day</span>
              </div>
            </Link>
          </div>
        </div>

        {/* ---------------------------------------------------------- */}
        {/* Company rail                                                */}
        {/* ---------------------------------------------------------- */}
        <div className="space-y-4 xl:col-span-3">
          <Card padded={false}>
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Out today
              </h2>
              <Link href="/calendar" className="text-xs text-zinc-600 hover:text-zinc-400">
                Calendar →
              </Link>
            </div>
            {!data ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : data.whoIsOut.length === 0 ? (
              <EmptyState title="Everyone is in today." />
            ) : (
              <ul className="divide-y divide-zinc-800/60">
                {data.whoIsOut.map((person) => (
                  <OutRow key={person.userId} person={person} />
                ))}
              </ul>
            )}
          </Card>

          {data?.nextHoliday && (
            <Card>
              <CardHeader title="Next holiday" />
              <div className="flex items-start gap-2.5">
                <IconSun size={16} className="mt-0.5 shrink-0 text-teal-400" />
                <div className="min-w-0">
                  <p className="truncate text-sm text-zinc-200">{data.nextHoliday.name}</p>
                  <p className="text-xs text-zinc-500">
                    {formatDateKey(data.nextHoliday.date, "EEEE, d MMMM")}
                    {data.nextHoliday.optional && " · optional"}
                  </p>
                </div>
              </div>
            </Card>
          )}

          {data && data.celebrations.length > 0 && (
            <Card padded={false}>
              <div className="border-b border-zinc-800/80 px-4 py-2.5">
                <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                  Coming up
                </h2>
              </div>
              <ul className="divide-y divide-zinc-800/60">
                {data.celebrations.slice(0, 5).map((c) => (
                  <li key={`${c.userId}-${c.kind}`} className="flex items-center gap-2.5 px-4 py-2.5">
                    {c.kind === "birthday" ? (
                      <IconCake size={15} className="shrink-0 text-rose-400" />
                    ) : (
                      <IconAward size={15} className="shrink-0 text-amber-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] text-zinc-300">{c.name ?? c.email}</p>
                      <p className="text-[11px] text-zinc-600">
                        {c.kind === "birthday" ? "Birthday" : `${c.years} year${c.years === 1 ? "" : "s"}`}
                        {" · "}
                        {c.daysAway === 0 ? "today" : c.daysAway === 1 ? "tomorrow" : formatDateKey(c.date, "d MMM")}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card padded={false}>
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Notice board
              </h2>
              {isAdmin && (
                <Link href="/settings/notices" className="text-xs text-zinc-600 hover:text-zinc-400">
                  Post →
                </Link>
              )}
            </div>
            {!data ? (
              <div className="p-4">
                <Skeleton className="h-12 w-full" />
              </div>
            ) : data.announcements.length === 0 ? (
              <EmptyState icon={<IconMegaphone size={20} />} title="No notices right now." />
            ) : (
              <ul className="divide-y divide-zinc-800/60">
                {data.announcements.map((a) => (
                  <li key={a.id} className="px-4 py-3">
                    <div className="mb-1 flex items-center gap-2">
                      {a.pinned && <Badge tone="warn">Pinned</Badge>}
                      <Badge tone={a.category === "URGENT" ? "bad" : "neutral"}>
                        {a.categoryLabel}
                      </Badge>
                    </div>
                    <p className="text-[13px] font-medium text-zinc-200">{a.title}</p>
                    <p className="mt-0.5 line-clamp-3 text-xs leading-relaxed text-zinc-500">
                      {a.body}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

/* ------------------------------------------------------------------ */

function OutRow({ person }: { person: AbsentColleague }) {
  const half = person.portion < 1;
  return (
    <li className="flex items-center gap-2.5 px-4 py-2.5">
      <Avatar name={person.name} email={person.email} size={26} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] text-zinc-300">{person.name ?? person.email}</p>
        <p className="truncate text-[11px] text-zinc-600">
          {person.typeLabel}
          {half && " · half day"}
          {person.department && ` · ${person.department}`}
        </p>
      </div>
      <span className="shrink-0 font-mono-dm text-[11px] text-zinc-600">
        back {formatDateKey(person.returnsOn, "d MMM")}
      </span>
    </li>
  );
}

function QuotaBar({
  label,
  used,
  quota,
  tone,
}: {
  label: string;
  used: number;
  quota: number;
  tone: "emerald" | "amber" | "sky";
}) {
  const pct = quota <= 0 ? 0 : Math.min(100, (used / quota) * 100);
  const remaining = Math.max(0, Math.round((quota - used) * 2) / 2);
  const barTone = { emerald: "bg-emerald-500", amber: "bg-amber-500", sky: "bg-sky-500" }[tone];

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="truncate text-[13px] text-zinc-400">{label}</span>
        <span className="shrink-0 font-mono-dm text-xs text-zinc-500">
          <span className="text-zinc-200">{remaining}</span> / {quota} left
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
        <div
          className={`h-full rounded-full transition-all ${barTone}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}
