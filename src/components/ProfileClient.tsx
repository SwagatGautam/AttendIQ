"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "./AppShell";
import { ToastHost, useToast } from "./Toast";
import type { DirectoryPerson, LeaveBalance } from "./types";
import { formatDateKey } from "@/lib/format";
import { Avatar, Badge, Button, Card, CardHeader, Field, Input, Skeleton } from "./ui";

export default function ProfileClient({ isAdmin }: { isAdmin: boolean }) {
  const [person, setPerson] = useState<DirectoryPerson | null>(null);
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast, showToast, dismiss } = useToast();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/profile");
    if (!res.ok) return;
    const payload = await res.json();
    setPerson(payload.person);
    setBalance(payload.balance);
    setName(payload.person.name ?? "");
    setPhone(payload.person.phone ?? "");
    setDateOfBirth(payload.person.dateOfBirth ?? "");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, dateOfBirth: dateOfBirth || null }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Could not save your profile.");
        return;
      }
      showToast(payload.message, "success");
      await load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell isAdmin={isAdmin} title="Profile" subtitle="How you appear in the directory.">
      <ToastHost toast={toast} onDismiss={dismiss} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <Card>
            <CardHeader title="Your details" hint="Only you can change these." />

            {!person ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <form onSubmit={save} className="space-y-3">
                <div className="mb-1 flex items-center gap-3">
                  <Avatar name={person.name} email={person.email} size={48} />
                  <div className="min-w-0">
                    <p className="truncate text-sm text-zinc-200">{person.email}</p>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      {person.role === "ADMIN" && <Badge tone="good">Admin</Badge>}
                      {person.employeeCode && (
                        <span className="font-mono-dm text-[11px] text-zinc-600">
                          {person.employeeCode}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <Field label="Full name">
                  <Input value={name} onChange={(e) => setName(e.target.value)} required />
                </Field>

                <Field label="Phone" hint="Optional. Shown to colleagues in the directory.">
                  <Input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+977 98…"
                  />
                </Field>

                <Field
                  label="Date of birth"
                  hint="Used only for the birthday list. Leave blank to opt out."
                >
                  <Input
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                  />
                </Field>

                {error && (
                  <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {error}
                  </p>
                )}

                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? "Saving…" : "Save profile"}
                </Button>
              </form>
            )}
          </Card>
        </div>

        <div className="space-y-4 xl:col-span-4">
          <Card>
            <CardHeader title="Employment" hint="Maintained by HR." />
            {!person ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <dl className="divide-y divide-zinc-800/60 text-sm">
                <Row label="Designation" value={person.designation} />
                <Row label="Department" value={person.department} />
                <Row label="Reports to" value={person.managerName} />
                <Row
                  label="Joined"
                  value={person.joinedAt ? formatDateKey(person.joinedAt, "d MMMM yyyy") : null}
                />
                <Row
                  label="Tenure"
                  value={
                    person.tenureYears === null
                      ? null
                      : person.tenureYears === 0
                        ? "Under a year"
                        : `${person.tenureYears} year${person.tenureYears === 1 ? "" : "s"}`
                  }
                />
                <Row
                  label="Direct reports"
                  value={person.reportCount > 0 ? String(person.reportCount) : null}
                />
              </dl>
            )}
            <p className="mt-3 text-xs leading-relaxed text-zinc-600">
              Something wrong here? An administrator can correct it from the directory — these
              fields decide the org chart, so they are not self-editable.
            </p>
          </Card>
        </div>

        <div className="space-y-4 xl:col-span-3">
          <Card>
            <CardHeader title="Leave balance" hint={balance ? balance.yearLabel : undefined} />
            {!balance ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <dl className="divide-y divide-zinc-800/60 text-sm">
                {balance.pools.map((pool) => (
                  <div key={pool.type} className="flex items-baseline justify-between py-2">
                    <dt className="text-zinc-500">{pool.label}</dt>
                    <dd className="font-mono-dm text-zinc-200">
                      {pool.remaining}
                      <span className="text-zinc-600">/{pool.quota}</span>
                    </dd>
                  </div>
                ))}
                <div className="flex items-baseline justify-between py-2">
                  <dt className="text-zinc-500">{balance.currentMonth.label}</dt>
                  <dd className="font-mono-dm text-zinc-200">
                    {balance.currentMonth.remaining}
                    <span className="text-zinc-600">/{balance.currentMonth.cap}</span>
                  </dd>
                </div>
              </dl>
            )}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="shrink-0 text-zinc-500">{label}</dt>
      <dd className="truncate text-right text-zinc-200">
        {value ?? <span className="text-zinc-700">Not set</span>}
      </dd>
    </div>
  );
}
