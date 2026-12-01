"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "./AppShell";
import { ToastHost, useToast } from "./Toast";
import type {
  HalfDaySlot,
  HolidayView,
  LeaveBalance,
  LeaveRequestView,
  LeaveType,
  Policy,
} from "./types";
import { formatDateKey } from "@/lib/format";
import { IconPlane } from "./icons";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Segmented,
  Select,
  Skeleton,
  StatTile,
  Textarea,
} from "./ui";

interface LeavePayload {
  balance: LeaveBalance;
  requests: LeaveRequestView[];
  policy: Policy["leave"];
}

const TYPE_OPTIONS: { value: LeaveType; label: string }[] = [
  { value: "ANNUAL", label: "Annual" },
  { value: "SICK", label: "Sick" },
  { value: "UNPAID", label: "Unpaid" },
];

const HALF_DAY_OPTIONS: { value: HalfDaySlot; label: string }[] = [
  { value: "NONE", label: "Full day" },
  { value: "FIRST_HALF", label: "First half" },
  { value: "SECOND_HALF", label: "Second half" },
];

/** Today as a calendar key in the browser's own zone — good enough for a date input default. */
function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

function addDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function LeaveClient({ isAdmin }: { isAdmin: boolean }) {
  const [data, setData] = useState<LeavePayload | null>(null);
  const [holidays, setHolidays] = useState<HolidayView[]>([]);
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast, showToast, dismiss } = useToast();

  const [type, setType] = useState<LeaveType>("ANNUAL");
  const [startDate, setStartDate] = useState(todayKey());
  const [endDate, setEndDate] = useState(todayKey());
  const [halfDay, setHalfDay] = useState<HalfDaySlot>("NONE");
  const [reason, setReason] = useState("");
  const [contact, setContact] = useState("");

  const load = useCallback(async () => {
    const [leaveRes, holidayRes, dashRes] = await Promise.all([
      fetch("/api/leave"),
      fetch("/api/holidays"),
      fetch("/api/dashboard"),
    ]);
    if (leaveRes.ok) setData(await leaveRes.json());
    if (holidayRes.ok) setHolidays((await holidayRes.json()).holidays ?? []);
    if (dashRes.ok) setWorkingDays((await dashRes.json()).policy?.workingDays ?? [1, 2, 3, 4, 5]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // A range cannot end before it starts, and a half day is a single date.
  useEffect(() => {
    if (endDate < startDate) setEndDate(startDate);
  }, [startDate, endDate]);

  useEffect(() => {
    if (startDate !== endDate && halfDay !== "NONE") setHalfDay("NONE");
  }, [startDate, endDate, halfDay]);

  const holidayKeys = useMemo(() => new Set(holidays.map((h) => h.date)), [holidays]);

  /**
   * What the request will cost, mirroring the server's rule so the number the
   * user sees before submitting matches the one they are charged.
   */
  const estimate = useMemo(() => {
    if (endDate < startDate) return { days: 0, skipped: 0 };
    let days = 0;
    let skipped = 0;
    for (let cursor = startDate; cursor <= endDate; cursor = addDays(cursor, 1)) {
      const dow = new Date(`${cursor}T00:00:00.000Z`).getUTCDay();
      if (!workingDays.includes(dow) || holidayKeys.has(cursor)) skipped += 1;
      else days += halfDay === "NONE" ? 1 : 0.5;
      if (days > 400) break;
    }
    return { days, skipped };
  }, [startDate, endDate, halfDay, workingDays, holidayKeys]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, startDate, endDate, halfDay, reason, contact }),
      });
      const payload = await res.json();

      if (!res.ok) {
        setError(payload.error ?? "That application could not be filed.");
        return;
      }

      showToast(payload.message, "success");
      setReason("");
      setContact("");
      await load();
    } catch {
      setError("Could not reach the server. Check your connection and retry.");
    } finally {
      setSubmitting(false);
    }
  };

  const cancel = async (request: LeaveRequestView) => {
    setCancelling(request.id);
    try {
      const res = await fetch(`/api/leave/${request.id}`, { method: "DELETE" });
      const payload = await res.json();
      if (!res.ok) {
        showToast(payload.error ?? "Could not withdraw that request.", "error");
        return;
      }
      showToast(payload.message, "info");
      await load();
    } finally {
      setCancelling(null);
    }
  };

  const balance = data?.balance;
  const annual = balance?.pools.find((p) => p.type === "ANNUAL");
  const sick = balance?.pools.find((p) => p.type === "SICK");

  const monthlyExceeded =
    balance && type !== "UNPAID" && estimate.days > balance.currentMonth.remaining;

  return (
    <AppShell
      isAdmin={isAdmin}
      title="Time off"
      subtitle={
        data
          ? `Approved on submission — no waiting. ${data.policy.monthlyCap} days a month, ${data.policy.annualQuota} annual and ${data.policy.sickQuota} sick a year.`
          : "Loading…"
      }
    >
      <ToastHost toast={toast} onDismiss={dismiss} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Annual left"
          value={annual ? annual.remaining : null}
          unit="d"
          hint={annual ? `${annual.used} of ${annual.quota} used` : ""}
          tone={annual && annual.remaining === 0 ? "warn" : "default"}
        />
        <StatTile
          label="Sick left"
          value={sick ? sick.remaining : null}
          unit="d"
          hint={sick ? `${sick.used} of ${sick.quota} used` : ""}
          tone={sick && sick.remaining === 0 ? "warn" : "default"}
        />
        <StatTile
          label={balance ? `${balance.currentMonth.label.split(" ")[0]} cap` : "Monthly cap"}
          value={balance ? balance.currentMonth.remaining : null}
          unit="d"
          hint={balance ? `of ${balance.currentMonth.cap} this month` : ""}
          tone={balance && balance.currentMonth.remaining === 0 ? "warn" : "good"}
        />
        <StatTile
          label="Unpaid taken"
          value={balance ? balance.unpaidUsed : null}
          unit="d"
          hint={balance ? `leave year ${balance.yearLabel}` : ""}
          tone={balance && balance.unpaidUsed > 0 ? "warn" : "default"}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Apply */}
        <div className="xl:col-span-5">
          <Card>
            <CardHeader title="Apply for leave" hint="Approved the moment you submit." />

            <form onSubmit={submit} className="space-y-3">
              <div>
                <span className="mb-1 block text-[11px] uppercase tracking-[0.12em] text-zinc-500">
                  Type
                </span>
                <Segmented options={TYPE_OPTIONS} value={type} onChange={setType} className="w-full" />
                {type === "UNPAID" && (
                  <p className="mt-1.5 text-xs text-amber-400/80">
                    Unpaid leave sits outside your quota and the monthly cap, and is reported to
                    admins separately.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label="From">
                  <Input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                  />
                </Field>
                <Field label="To">
                  <Input
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                  />
                </Field>
              </div>

              <Field
                label="Duration"
                hint={
                  startDate === endDate
                    ? "Half days are available on a single date."
                    : "Ranges are always charged as whole days."
                }
              >
                <Select
                  value={halfDay}
                  onChange={(e) => setHalfDay(e.target.value as HalfDaySlot)}
                  disabled={startDate !== endDate}
                >
                  {HALF_DAY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Reason" hint="Kept on record; visible to administrators.">
                <Textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Family function out of town"
                  required
                  minLength={3}
                />
              </Field>

              <Field label="Contact while away" hint="Optional.">
                <Input
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="+977 98…"
                />
              </Field>

              {/* Cost preview, computed with the same rule the server applies. */}
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-zinc-500">This will use</span>
                  <span className="font-mono-dm text-sm text-zinc-100">
                    {estimate.days === 0.5 ? "half a day" : `${estimate.days} day${estimate.days === 1 ? "" : "s"}`}
                  </span>
                </div>
                {estimate.skipped > 0 && (
                  <p className="mt-1 text-[11px] text-zinc-600">
                    {estimate.skipped} non-working/holiday day{estimate.skipped === 1 ? "" : "s"} in that
                    range {estimate.skipped === 1 ? "is" : "are"} not charged.
                  </p>
                )}
                {monthlyExceeded && (
                  <p className="mt-1 text-[11px] text-amber-400">
                    Over your {balance!.currentMonth.label} cap — {balance!.currentMonth.remaining}{" "}
                    day{balance!.currentMonth.remaining === 1 ? "" : "s"} left. This will be refused.
                  </p>
                )}
              </div>

              {error && (
                <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs leading-relaxed text-rose-300">
                  {error}
                </p>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                disabled={submitting || estimate.days === 0}
              >
                {submitting ? "Filing…" : "Apply and approve"}
              </Button>
            </form>
          </Card>
        </div>

        {/* Monthly usage */}
        <div className="space-y-4 xl:col-span-3">
          <Card>
            <CardHeader
              title="Monthly usage"
              hint={balance ? `Cap of ${balance.currentMonth.cap} days each month` : undefined}
            />
            {balance ? (
              <ul className="space-y-1.5">
                {balance.months.map((month) => {
                  const pct = Math.min(100, (month.used / month.cap) * 100);
                  const isCurrent = month.month === balance.currentMonth.month;
                  return (
                    <li key={month.month} className="flex items-center gap-2.5">
                      <span
                        className={`w-8 shrink-0 font-mono-dm text-[11px] ${
                          isCurrent ? "text-emerald-400" : "text-zinc-600"
                        }`}
                      >
                        {month.label.slice(0, 3)}
                      </span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className={`h-full rounded-full ${
                            month.used >= month.cap ? "bg-amber-500" : "bg-emerald-500"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-10 shrink-0 text-right font-mono-dm text-[11px] text-zinc-500">
                        {month.used}/{month.cap}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Skeleton className="h-40 w-full" />
            )}
          </Card>
        </div>

        {/* History */}
        <div className="xl:col-span-4">
          <Card padded={false} className="h-full">
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Your applications
              </h2>
              <span className="text-xs text-zinc-600">{data?.requests.length ?? 0}</span>
            </div>

            {!data ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : data.requests.length === 0 ? (
              <EmptyState
                icon={<IconPlane size={22} />}
                title="No leave booked yet."
                body="Anything you apply for is approved instantly and will appear here."
              />
            ) : (
              <ul className="max-h-[560px] divide-y divide-zinc-800/60 overflow-y-auto">
                {data.requests.map((request) => (
                  <li key={request.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            tone={
                              request.status === "CANCELLED"
                                ? "neutral"
                                : request.type === "SICK"
                                  ? "warn"
                                  : request.type === "UNPAID"
                                    ? "bad"
                                    : "good"
                            }
                          >
                            {request.typeLabel}
                          </Badge>
                          {request.status === "CANCELLED" ? (
                            <Badge tone="neutral">Withdrawn</Badge>
                          ) : (
                            <Badge tone="info">Approved</Badge>
                          )}
                          {request.halfDay !== "NONE" && (
                            <Badge tone="violet">
                              {request.halfDay === "FIRST_HALF" ? "1st half" : "2nd half"}
                            </Badge>
                          )}
                        </div>

                        <p className="mt-1.5 text-[13px] text-zinc-200">
                          {request.startDate === request.endDate
                            ? formatDateKey(request.startDate, "EEE, d MMM yyyy")
                            : `${formatDateKey(request.startDate, "d MMM")} – ${formatDateKey(
                                request.endDate,
                                "d MMM yyyy"
                              )}`}
                          <span className="text-zinc-600"> · {request.daysLabel}</span>
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500">{request.reason}</p>
                      </div>

                      {request.cancellable && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => cancel(request)}
                          disabled={cancelling === request.id}
                          className="shrink-0"
                        >
                          {cancelling === request.id ? "…" : "Withdraw"}
                        </Button>
                      )}
                    </div>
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
