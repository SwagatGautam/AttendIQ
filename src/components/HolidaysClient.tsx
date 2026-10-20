"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "./AppShell";
import { ToastHost, useToast } from "./Toast";
import type { HolidayView } from "./types";
import { formatDateKey } from "@/lib/format";
import { IconSun } from "./icons";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Skeleton,
} from "./ui";

export default function HolidaysClient() {
  const [holidays, setHolidays] = useState<HolidayView[] | null>(null);
  const [yearLabel, setYearLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast, showToast, dismiss } = useToast();

  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [optional, setOptional] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/holidays");
    if (res.ok) {
      const payload = await res.json();
      setHolidays(payload.holidays);
      setYearLabel(payload.yearLabel);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, name, optional }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Could not add that holiday.");
        return;
      }
      showToast(`${payload.holiday.name} added to the calendar.`, "success");
      setName("");
      setDate("");
      setOptional(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (holiday: HolidayView) => {
    setRemoving(holiday.id);
    try {
      const res = await fetch(`/api/holidays/${holiday.id}`, { method: "DELETE" });
      const payload = await res.json();
      if (!res.ok) {
        showToast(payload.error ?? "Could not remove that.", "error");
        return;
      }
      showToast(payload.message, "info");
      await load();
    } finally {
      setRemoving(null);
    }
  };

  const upcoming = (holidays ?? []).filter((h) => !h.isPast);
  const past = (holidays ?? []).filter((h) => h.isPast);

  return (
    <AppShell
      isAdmin
      title="Holiday calendar"
      subtitle={`Company-wide days off${yearLabel ? ` for ${yearLabel}` : ""}. Excluded from expected hours and never charged as leave.`}
    >
      <ToastHost toast={toast} onDismiss={dismiss} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-4">
          <Card>
            <CardHeader title="Add a holiday" />
            <form onSubmit={add} className="space-y-3">
              <Field label="Date">
                <Input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </Field>

              <Field label="Name">
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dashain"
                  required
                />
              </Field>

              <label className="flex items-start gap-2.5 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={optional}
                  onChange={(e) => setOptional(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald-500"
                />
                <span className="text-xs leading-relaxed text-zinc-400">
                  Optional holiday
                  <span className="mt-0.5 block text-zinc-600">
                    Shown on the calendar but still counted as a working day for expected hours.
                  </span>
                </span>
              </label>

              {error && (
                <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </p>
              )}

              <Button type="submit" variant="primary" className="w-full" disabled={saving}>
                {saving ? "Adding…" : "Add holiday"}
              </Button>
            </form>
          </Card>
        </div>

        <div className="space-y-4 xl:col-span-8">
          <Card padded={false}>
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Upcoming
              </h2>
              <span className="text-xs text-zinc-600">{upcoming.length}</span>
            </div>
            {!holidays ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : upcoming.length === 0 ? (
              <EmptyState
                icon={<IconSun size={22} />}
                title="No holidays on the calendar yet."
                body="Until one is added, every working day counts toward expected hours."
              />
            ) : (
              <ul className="divide-y divide-zinc-800/60">
                {upcoming.map((holiday) => (
                  <HolidayRow
                    key={holiday.id}
                    holiday={holiday}
                    removing={removing === holiday.id}
                    onRemove={() => remove(holiday)}
                  />
                ))}
              </ul>
            )}
          </Card>

          {past.length > 0 && (
            <Card padded={false}>
              <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2.5">
                <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                  Earlier this year
                </h2>
                <span className="text-xs text-zinc-600">{past.length}</span>
              </div>
              <ul className="divide-y divide-zinc-800/60 opacity-60">
                {past.map((holiday) => (
                  <HolidayRow
                    key={holiday.id}
                    holiday={holiday}
                    removing={removing === holiday.id}
                    onRemove={() => remove(holiday)}
                  />
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </AppShell>
  );
}

function HolidayRow({
  holiday,
  removing,
  onRemove,
}: {
  holiday: HolidayView;
  removing: boolean;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <IconSun size={15} className="shrink-0 text-teal-400" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-[13px] text-zinc-200">{holiday.name}</p>
          {holiday.optional && <Badge tone="neutral">Optional</Badge>}
        </div>
        <p className="text-[11px] text-zinc-600">
          {formatDateKey(holiday.date, "EEEE, d MMMM yyyy")}
        </p>
      </div>
      <Button size="sm" variant="ghost" onClick={onRemove} disabled={removing}>
        {removing ? "…" : "Remove"}
      </Button>
    </li>
  );
}
