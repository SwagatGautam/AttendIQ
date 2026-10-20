"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "./AppShell";
import { ToastHost, useToast } from "./Toast";
import type { RegularizationType, RegularizationView } from "./types";
import { formatDateKey, formatDuration, formatTimeIn } from "@/lib/format";
import { IconWrench } from "./icons";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Select,
  Skeleton,
  Textarea,
} from "./ui";

const TYPES: { value: RegularizationType; label: string; blurb: string }[] = [
  {
    value: "MISSED_PUNCH",
    label: "Missed punch",
    blurb: "You were at the office but the app did not record it.",
  },
  {
    value: "WORK_FROM_HOME",
    label: "Work from home",
    blurb: "You worked a full day remotely.",
  },
  {
    value: "ON_DUTY",
    label: "On duty",
    blurb: "Off-site on company business — client visit, field work, conference.",
  },
];

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

export default function CorrectionsClient({
  isAdmin,
  timezone,
}: {
  isAdmin: boolean;
  timezone: string;
}) {
  const [requests, setRequests] = useState<RegularizationView[] | null>(null);
  const [maxBackdate, setMaxBackdate] = useState(14);
  const [submitting, setSubmitting] = useState(false);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast, showToast, dismiss } = useToast();

  const [date, setDate] = useState(todayKey());
  const [type, setType] = useState<RegularizationType>("MISSED_PUNCH");
  const [from, setFrom] = useState("09:30");
  const [to, setTo] = useState("17:30");
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/regularization");
    if (res.ok) {
      const payload = await res.json();
      setRequests(payload.requests);
      setMaxBackdate(payload.maxBackdateDays);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      // The server checks these land on the stated date; sending a local-time
      // ISO string keeps the times the user typed meaning what they typed.
      const res = await fetch("/api/regularization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          type,
          requestedIn: new Date(`${date}T${from}:00`).toISOString(),
          requestedOut: new Date(`${date}T${to}:00`).toISOString(),
          reason,
        }),
      });
      const payload = await res.json();

      if (!res.ok) {
        setError(payload.error ?? "That correction could not be filed.");
        return;
      }

      showToast(payload.message, "success");
      setReason("");
      await load();
    } catch {
      setError("Could not reach the server. Check your connection and retry.");
    } finally {
      setSubmitting(false);
    }
  };

  const withdraw = async (id: string) => {
    setWithdrawing(id);
    try {
      const res = await fetch(`/api/regularization/${id}`, { method: "DELETE" });
      const payload = await res.json();
      if (!res.ok) {
        showToast(payload.error ?? "Could not withdraw that.", "error");
        return;
      }
      showToast(payload.message, "info");
      await load();
    } finally {
      setWithdrawing(null);
    }
  };

  const selected = TYPES.find((t) => t.value === type)!;

  return (
    <AppShell
      isAdmin={isAdmin}
      title="Corrections"
      subtitle={`Record a day the geofence missed. Auto-approved, and open for ${maxBackdate} days.`}
      timezone={timezone}
    >
      <ToastHost toast={toast} onDismiss={dismiss} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <Card>
            <CardHeader
              title="File a correction"
              hint="Your reason is kept on record and visible to administrators."
            />

            <form onSubmit={submit} className="space-y-3">
              <Field label="Type" hint={selected.blurb}>
                <Select value={type} onChange={(e) => setType(e.target.value as RegularizationType)}>
                  {TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Date">
                <Input
                  type="date"
                  value={date}
                  max={todayKey()}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Started">
                  <Input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required />
                </Field>
                <Field label="Finished">
                  <Input type="time" value={to} onChange={(e) => setTo(e.target.value)} required />
                </Field>
              </div>

              <Field label="What happened" hint="A sentence is enough.">
                <Textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Phone battery died before I could check out"
                  required
                  minLength={3}
                />
              </Field>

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
                disabled={submitting}
              >
                {submitting ? "Filing…" : "Submit correction"}
              </Button>
            </form>
          </Card>

          <p className="mt-3 px-1 text-xs leading-relaxed text-zinc-600">
            Corrections never become verified check-ins. Reports show these hours with a marker, so
            the difference between “the server saw you here” and “you say you were here” stays
            visible.
          </p>
        </div>

        <div className="xl:col-span-7">
          <Card padded={false}>
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Your corrections
              </h2>
              <span className="text-xs text-zinc-600">{requests?.length ?? 0}</span>
            </div>

            {!requests ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : requests.length === 0 ? (
              <EmptyState
                icon={<IconWrench size={22} />}
                title="Nothing to correct so far."
                body="If a check-in ever fails or you work off-site, file it here and it counts immediately."
              />
            ) : (
              <ul className="divide-y divide-zinc-800/60">
                {requests.map((request) => (
                  <li key={request.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={request.type === "MISSED_PUNCH" ? "info" : "violet"}>
                          {request.typeLabel}
                        </Badge>
                        <span className="text-[13px] text-zinc-200">
                          {formatDateKey(request.date, "EEE, d MMM yyyy")}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-zinc-500">{request.reason}</p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono-dm text-xs text-zinc-300">
                        {formatTimeIn(request.requestedIn, timezone)} –{" "}
                        {formatTimeIn(request.requestedOut, timezone)}
                      </p>
                      <p className="font-mono-dm text-[11px] text-zinc-600">
                        {formatDuration(request.minutes)}
                      </p>
                    </div>

                    {request.cancellable && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => withdraw(request.id)}
                        disabled={withdrawing === request.id}
                        className="shrink-0"
                      >
                        {withdrawing === request.id ? "…" : "Withdraw"}
                      </Button>
                    )}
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
