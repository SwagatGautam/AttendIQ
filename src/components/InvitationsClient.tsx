"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "./AppShell";
import { ToastHost, useToast } from "./Toast";
import { IconCopy, IconMail } from "./icons";
import type { DirectoryPerson } from "@/lib/directory";
import type { InvitationView } from "@/lib/invitations";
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
  type BadgeTone,
} from "./ui";

interface SendOutcome {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
}

const STATUS_TONE: Record<InvitationView["status"], BadgeTone> = {
  PENDING: "warn",
  ACCEPTED: "good",
  REVOKED: "neutral",
  EXPIRED: "neutral",
};

const STATUS_LABEL: Record<InvitationView["status"], string> = {
  PENDING: "Pending",
  ACCEPTED: "Accepted",
  REVOKED: "Revoked",
  EXPIRED: "Expired",
};

function relativeDay(iso: string): string {
  const days = Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${Math.abs(days)} days ago`;
}

export default function InvitationsClient() {
  const [invitations, setInvitations] = useState<InvitationView[] | null>(null);
  const [people, setPeople] = useState<DirectoryPerson[]>([]);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [emailFrom, setEmailFrom] = useState<string | null>(null);
  const [transport, setTransport] = useState<string>("none");

  const [testing, setTesting] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The most recent link, kept visible so it can be copied if email failed. */
  const [lastLink, setLastLink] = useState<{ email: string; url: string } | null>(null);

  const { toast, showToast, dismiss } = useToast();

  const [form, setForm] = useState({
    email: "",
    name: "",
    role: "EMPLOYEE",
    department: "",
    designation: "",
    employeeCode: "",
    managerId: "",
    allowRemoteCheckout: false,
  });

  const load = useCallback(async () => {
    const [invRes, dirRes] = await Promise.all([
      fetch("/api/invitations"),
      fetch("/api/directory"),
    ]);
    if (invRes.ok) {
      const payload = await invRes.json();
      setInvitations(payload.invitations);
      setEmailEnabled(payload.emailEnabled);
      setEmailFrom(payload.emailFrom);
      setTransport(payload.emailTransport ?? "none");
    }
    if (dirRes.ok) {
      const payload = await dirRes.json();
      setPeople(payload.people ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const announce = (outcome: SendOutcome, email: string, url: string) => {
    setLastLink({ email, url });
    if (outcome.ok) {
      showToast(`Invitation emailed to ${email}.`, "success");
    } else if (outcome.skipped) {
      showToast(`Invitation created for ${email}. Email is off — copy the link below.`, "info");
    } else {
      showToast(`Invitation created, but the email did not send: ${outcome.reason}`, "error");
    }
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Could not send that invitation.");
        return;
      }
      announce(payload.delivery, payload.invitation.email, payload.inviteUrl);
      setForm({
        email: "",
        name: "",
        role: "EMPLOYEE",
        department: "",
        designation: "",
        employeeCode: "",
        managerId: "",
        allowRemoteCheckout: false,
      });
      await load();
    } finally {
      setSending(false);
    }
  };

  const resend = async (invitation: InvitationView) => {
    setBusyId(invitation.id);
    try {
      const res = await fetch(`/api/invitations/${invitation.id}`, { method: "POST" });
      const payload = await res.json();
      if (!res.ok) {
        showToast(payload.error ?? "Could not resend that.", "error");
        return;
      }
      announce(payload.delivery, invitation.email, payload.inviteUrl);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const revoke = async (invitation: InvitationView) => {
    setBusyId(invitation.id);
    try {
      const res = await fetch(`/api/invitations/${invitation.id}`, { method: "DELETE" });
      const payload = await res.json();
      if (!res.ok) {
        showToast(payload.error ?? "Could not revoke that.", "error");
        return;
      }
      showToast(payload.message, "info");
      if (lastLink?.email === invitation.email) setLastLink(null);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/invitations/test", { method: "POST" });
      const payload = await res.json();
      showToast(
        res.ok ? payload.message : `Email is not working: ${payload.error}`,
        res.ok ? "success" : "error"
      );
    } finally {
      setTesting(false);
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast("Invitation link copied.", "success");
    } catch {
      showToast("Could not copy — select the link and copy it manually.", "error");
    }
  };

  const pending = useMemo(
    () => (invitations ?? []).filter((i) => i.status === "PENDING"),
    [invitations]
  );
  const settled = useMemo(
    () => (invitations ?? []).filter((i) => i.status !== "PENDING"),
    [invitations]
  );

  const managers = people.filter((p) => p.active);

  return (
    <AppShell
      isAdmin
      title="Invitations"
      subtitle="Invite people to the workspace. They set their own password; the profile you fill in here comes with them."
    >
      <ToastHost toast={toast} onDismiss={dismiss} />

      {!emailEnabled ? (
        <div className="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3">
          <p className="text-xs leading-relaxed text-amber-200">
            <span className="font-medium">Email delivery is off.</span> Invitations still work —
            each one produces a link you can copy and send yourself. Set{" "}
            <code className="rounded bg-amber-500/15 px-1 py-0.5">SMTP_USER</code> and{" "}
            <code className="rounded bg-amber-500/15 px-1 py-0.5">SMTP_PASSWORD</code> (or{" "}
            <code className="rounded bg-amber-500/15 px-1 py-0.5">RESEND_API_KEY</code>) to have
            AttendIQ send them automatically.
          </p>
        </div>
      ) : (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-900/40 px-4 py-2.5">
          <p className="text-xs text-zinc-400">
            Sending over <span className="text-zinc-200">{transport.toUpperCase()}</span>
            {emailFrom && (
              <>
                {" as "}
                <span className="text-zinc-200">{emailFrom}</span>
              </>
            )}
            .
          </p>
          <Button size="sm" onClick={sendTest} disabled={testing}>
            {testing ? "Sending…" : "Send test to myself"}
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-4">
          <Card>
            <CardHeader
              title="Invite someone"
              hint={emailFrom ? `Sent from ${emailFrom}` : undefined}
            />
            <form onSubmit={invite} className="space-y-3">
              <Field label="Email">
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="person@company.com"
                  required
                />
              </Field>

              <Field label="Name" hint="Optional — they can set it themselves.">
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Asha Shrestha"
                />
              </Field>

              <div className="grid grid-cols-2 gap-2.5">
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
                    placeholder="Developer"
                  />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <Field label="Employee code">
                  <Input
                    value={form.employeeCode}
                    onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
                    placeholder="ENG-014"
                  />
                </Field>
                <Field label="Access">
                  <Select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                  >
                    <option value="EMPLOYEE">Employee</option>
                    <option value="ADMIN">Administrator</option>
                  </Select>
                </Field>
              </div>

              <Field label="Reports to">
                <Select
                  value={form.managerId}
                  onChange={(e) => setForm({ ...form, managerId: e.target.value })}
                >
                  <option value="">Nobody</option>
                  {managers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name ?? p.email}
                    </option>
                  ))}
                </Select>
              </Field>

              <label className="flex items-center gap-2 text-xs text-zinc-400">
                <input
                  type="checkbox"
                  checked={form.allowRemoteCheckout}
                  onChange={(e) => setForm({ ...form, allowRemoteCheckout: e.target.checked })}
                />
                Can check out away from the office
              </label>

              {error && (
                <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </p>
              )}

              <Button type="submit" variant="primary" className="w-full" disabled={sending}>
                {sending ? "Sending…" : emailEnabled ? "Send invitation" : "Create invitation"}
              </Button>
            </form>
          </Card>

          {lastLink && (
            <Card className="mt-4">
              <CardHeader
                title="Invitation link"
                hint={`For ${lastLink.email}. Valid once, until it expires.`}
              />
              <p className="break-all rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 font-mono text-[11px] leading-relaxed text-zinc-400">
                {lastLink.url}
              </p>
              <Button
                size="sm"
                className="mt-2 w-full"
                onClick={() => copy(lastLink.url)}
              >
                <IconCopy size={14} />
                Copy link
              </Button>
            </Card>
          )}
        </div>

        <div className="space-y-4 xl:col-span-8">
          <Card padded={false}>
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Awaiting acceptance
              </h2>
              <span className="text-xs text-zinc-600">{pending.length}</span>
            </div>
            {!invitations ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : pending.length === 0 ? (
              <EmptyState
                icon={<IconMail size={22} />}
                title="No invitations outstanding."
                body="Invite someone and their link appears here until they accept it."
              />
            ) : (
              <ul className="divide-y divide-zinc-800/60">
                {pending.map((invitation) => (
                  <InvitationRow
                    key={invitation.id}
                    invitation={invitation}
                    busy={busyId === invitation.id}
                    onResend={() => resend(invitation)}
                    onRevoke={() => revoke(invitation)}
                  />
                ))}
              </ul>
            )}
          </Card>

          {settled.length > 0 && (
            <Card padded={false}>
              <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2.5">
                <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                  Closed
                </h2>
                <span className="text-xs text-zinc-600">{settled.length}</span>
              </div>
              <ul className="divide-y divide-zinc-800/60 opacity-70">
                {settled.map((invitation) => (
                  <InvitationRow
                    key={invitation.id}
                    invitation={invitation}
                    busy={busyId === invitation.id}
                    onResend={() => resend(invitation)}
                    onRevoke={() => revoke(invitation)}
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

function InvitationRow({
  invitation,
  busy,
  onResend,
  onRevoke,
}: {
  invitation: InvitationView;
  busy: boolean;
  onResend: () => void;
  onRevoke: () => void;
}) {
  const meta = [invitation.designation, invitation.department].filter(Boolean).join(" · ");
  const canResend = invitation.status === "PENDING" || invitation.status === "EXPIRED";
  const canRevoke = invitation.status === "PENDING";

  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <IconMail size={15} className="shrink-0 text-zinc-600" />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-[13px] text-zinc-200">
            {invitation.name ?? invitation.email}
          </p>
          <Badge tone={STATUS_TONE[invitation.status]}>{STATUS_LABEL[invitation.status]}</Badge>
          {invitation.role === "ADMIN" && <Badge tone="info">Admin</Badge>}
        </div>

        <p className="truncate text-[11px] text-zinc-600">
          {invitation.name ? `${invitation.email} · ` : ""}
          {meta ? `${meta} · ` : ""}
          {invitation.status === "PENDING"
            ? `expires ${relativeDay(invitation.expiresAt)}`
            : invitation.status === "ACCEPTED" && invitation.acceptedAt
              ? `accepted ${relativeDay(invitation.acceptedAt)}`
              : `expired ${relativeDay(invitation.expiresAt)}`}
        </p>

        {invitation.lastSendError && invitation.status === "PENDING" && (
          <p className="mt-1 truncate text-[11px] text-amber-400/80" title={invitation.lastSendError}>
            Not delivered: {invitation.lastSendError}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {canResend && (
          <Button size="sm" variant="ghost" onClick={onResend} disabled={busy}>
            {busy ? "…" : "Resend"}
          </Button>
        )}
        {canRevoke && (
          <Button size="sm" variant="ghost" onClick={onRevoke} disabled={busy}>
            Revoke
          </Button>
        )}
      </div>
    </li>
  );
}
