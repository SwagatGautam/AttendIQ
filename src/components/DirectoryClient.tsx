"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "./AppShell";
import { ToastHost, useToast } from "./Toast";
import type { Celebration, DirectoryPerson } from "./types";
import { formatDateKey } from "@/lib/format";
import { IconAward, IconCake, IconUsers } from "./icons";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
} from "./ui";

interface DirectoryPayload {
  people: DirectoryPerson[];
  departments: { name: string; count: number }[];
  celebrations: Celebration[];
  canEdit: boolean;
  viewerId: string;
}

export default function DirectoryClient({ isAdmin }: { isAdmin: boolean }) {
  const [data, setData] = useState<DirectoryPayload | null>(null);
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("all");
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<DirectoryPerson | null>(null);
  const { toast, showToast, dismiss } = useToast();

  const load = useCallback(async () => {
    const res = await fetch(`/api/directory${showInactive ? "?includeInactive=true" : ""}`);
    if (res.ok) setData(await res.json());
  }, [showInactive]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.people ?? []).filter((person) => {
      if (department !== "all" && (person.department ?? "Unassigned") !== department) return false;
      if (!needle) return true;
      return [person.name, person.email, person.designation, person.department, person.employeeCode]
        .filter(Boolean)
        .some((field) => field!.toLowerCase().includes(needle));
    });
  }, [data, query, department]);

  return (
    <AppShell
      isAdmin={isAdmin}
      title="Directory"
      subtitle={
        data
          ? `${data.people.filter((p) => p.active).length} people across ${data.departments.length} department${data.departments.length === 1 ? "" : "s"}`
          : "Loading…"
      }
      actions={
        isAdmin && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowInactive((v) => !v)}
          >
            {showInactive ? "Hide deactivated" : "Show deactivated"}
          </Button>
        )
      }
    >
      <ToastHost toast={toast} onDismiss={dismiss} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-9">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, email, role or code…"
              className="max-w-xs"
            />
            <Select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="max-w-[200px]"
            >
              <option value="all">All departments</option>
              {(data?.departments ?? []).map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name} ({d.count})
                </option>
              ))}
            </Select>
            <span className="text-xs text-zinc-600">{filtered.length} shown</span>
          </div>

          {!data ? (
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-[104px] w-full rounded-xl" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <Card>
              <EmptyState
                icon={<IconUsers size={22} />}
                title="Nobody matches that."
                body="Try a different search or department."
              />
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {filtered.map((person) => (
                <div
                  key={person.id}
                  className={`rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-3.5 transition-colors hover:border-zinc-700 ${
                    person.active ? "" : "opacity-60"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Avatar name={person.name} email={person.email} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-medium text-zinc-100">
                          {person.name ?? person.email.split("@")[0]}
                        </p>
                        {person.role === "ADMIN" && <Badge tone="good">Admin</Badge>}
                        {!person.active && <Badge tone="neutral">Inactive</Badge>}
                      </div>
                      <p className="truncate text-xs text-zinc-500">
                        {person.designation ?? "—"}
                        {person.department && ` · ${person.department}`}
                      </p>
                      <p className="truncate text-[11px] text-zinc-600">{person.email}</p>
                    </div>
                  </div>

                  <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-zinc-800/60 pt-2.5 text-[11px]">
                    <div>
                      <dt className="text-zinc-600">Code</dt>
                      <dd className="truncate font-mono-dm text-zinc-400">
                        {person.employeeCode ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-600">Tenure</dt>
                      <dd className="font-mono-dm text-zinc-400">
                        {person.tenureYears === null
                          ? "—"
                          : person.tenureYears === 0
                            ? "<1y"
                            : `${person.tenureYears}y`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-600">Reports to</dt>
                      <dd className="truncate text-zinc-400" title={person.managerName ?? "—"}>
                        {person.managerName?.split(" ")[0] ?? "—"}
                      </dd>
                    </div>
                  </dl>

                  {data.canEdit && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="mt-2 w-full"
                      onClick={() => setEditing(person)}
                    >
                      Edit details
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4 xl:col-span-3">
          <Card>
            <CardHeader title="Departments" />
            {!data ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <ul className="space-y-1.5">
                {data.departments.map((d) => {
                  const max = Math.max(...data.departments.map((x) => x.count), 1);
                  return (
                    <li key={d.name}>
                      <button
                        onClick={() => setDepartment(d.name === department ? "all" : d.name)}
                        className="w-full text-left"
                      >
                        <div className="mb-1 flex items-baseline justify-between gap-2">
                          <span
                            className={`truncate text-[13px] ${
                              department === d.name ? "text-emerald-400" : "text-zinc-400"
                            }`}
                          >
                            {d.name}
                          </span>
                          <span className="font-mono-dm text-xs text-zinc-600">{d.count}</span>
                        </div>
                        <div className="h-1 overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full rounded-full bg-zinc-600"
                            style={{ width: `${(d.count / max) * 100}%` }}
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card padded={false}>
            <div className="border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Birthdays & anniversaries
              </h2>
            </div>
            {!data ? (
              <div className="p-4">
                <Skeleton className="h-20 w-full" />
              </div>
            ) : data.celebrations.length === 0 ? (
              <EmptyState
                title="Nothing in the next six weeks."
                body="Dates appear here once people fill in their profile."
              />
            ) : (
              <ul className="max-h-[420px] divide-y divide-zinc-800/60 overflow-y-auto">
                {data.celebrations.map((c) => (
                  <li key={`${c.userId}-${c.kind}`} className="flex items-center gap-2.5 px-4 py-2.5">
                    {c.kind === "birthday" ? (
                      <IconCake size={15} className="shrink-0 text-rose-400" />
                    ) : (
                      <IconAward size={15} className="shrink-0 text-amber-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] text-zinc-300">{c.name ?? c.email}</p>
                      <p className="text-[11px] text-zinc-600">
                        {c.kind === "birthday"
                          ? "Birthday"
                          : `${c.years} year${c.years === 1 ? "" : "s"} with us`}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono-dm text-[11px] text-zinc-600">
                      {c.daysAway === 0 ? "today" : formatDateKey(c.date, "d MMM")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {editing && data && (
        <EditPersonModal
          person={editing}
          people={data.people}
          onClose={() => setEditing(null)}
          onSaved={async (message) => {
            showToast(message, "success");
            setEditing(null);
            await load();
          }}
          onError={(message) => showToast(message, "error")}
        />
      )}
    </AppShell>
  );
}

/* ------------------------------------------------------------------ */

function EditPersonModal({
  person,
  people,
  onClose,
  onSaved,
  onError,
}: {
  person: DirectoryPerson;
  people: DirectoryPerson[];
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [form, setForm] = useState({
    employeeCode: person.employeeCode ?? "",
    department: person.department ?? "",
    designation: person.designation ?? "",
    managerId: person.managerId ?? "",
    joinedAt: person.joinedAt ?? "",
    role: person.role,
    active: person.active,
  });
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${person.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const payload = await res.json();
      if (!res.ok) {
        onError(payload.error ?? "Could not save those changes.");
        return;
      }
      onSaved(`${person.name ?? person.email} updated.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={person.name ?? person.email}
      description="HR-controlled fields. People edit their own name, phone and birthday from their profile."
    >
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Employee code">
            <Input
              value={form.employeeCode}
              onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
              placeholder="EMP-014"
            />
          </Field>
          <Field label="Joining date">
            <Input
              type="date"
              value={form.joinedAt}
              onChange={(e) => setForm({ ...form, joinedAt: e.target.value })}
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Department">
            <Input
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              placeholder="Engineering"
            />
          </Field>
          <Field label="Designation">
            <Input
              value={form.designation}
              onChange={(e) => setForm({ ...form, designation: e.target.value })}
              placeholder="Senior Engineer"
            />
          </Field>
        </div>

        <Field label="Reports to">
          <Select
            value={form.managerId}
            onChange={(e) => setForm({ ...form, managerId: e.target.value })}
          >
            <option value="">No manager</option>
            {people
              .filter((p) => p.id !== person.id && p.active)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name ?? p.email}
                </option>
              ))}
          </Select>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Role">
            <Select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as "ADMIN" | "EMPLOYEE" })}
            >
              <option value="EMPLOYEE">Employee</option>
              <option value="ADMIN">Admin</option>
            </Select>
          </Field>
          <Field label="Account">
            <Select
              value={form.active ? "active" : "inactive"}
              onChange={(e) => setForm({ ...form, active: e.target.value === "active" })}
            >
              <option value="active">Active</option>
              <option value="inactive">Deactivated</option>
            </Select>
          </Field>
        </div>

        <div className="flex justify-end gap-2 border-t border-zinc-800 pt-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
