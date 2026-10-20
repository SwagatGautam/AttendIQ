"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import type { Role } from "@prisma/client";
import { Button, Field, Input } from "./ui";

interface PendingInvitation {
  email: string;
  name: string | null;
  role: Role;
  department: string | null;
  designation: string | null;
  invitedByName: string | null;
  expiresAt: string;
}

const MIN_PASSWORD_LENGTH = 8;

export default function InviteAcceptClient({
  token,
  invitation,
}: {
  token: string;
  invitation: PendingInvitation;
}) {
  const router = useRouter();
  const [name, setName] = useState(invitation.name ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("Those passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, name, password }),
      });
      const payload = await res.json();

      if (!res.ok) {
        setError(payload.error ?? "Could not activate your account.");
        return;
      }

      // Straight into the app — making someone who just chose a password type
      // it again on a login screen serves nothing.
      const signedIn = await signIn("credentials", {
        email: payload.email,
        password,
        redirect: false,
      });

      if (signedIn?.error) {
        // The account exists regardless, so send them somewhere that works.
        router.push("/login");
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const detail = [invitation.designation, invitation.department].filter(Boolean).join(" · ");

  return (
    <>
      <h1 className="text-lg font-semibold text-zinc-100">Activate your account</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
        {invitation.invitedByName ? (
          <>
            <span className="text-zinc-200">{invitation.invitedByName}</span> invited you to join
            AttendIQ.
          </>
        ) : (
          <>You have been invited to join AttendIQ.</>
        )}
      </p>

      <dl className="mt-4 space-y-1.5 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2.5 text-xs">
        <div className="flex justify-between gap-3">
          <dt className="text-zinc-500">Email</dt>
          <dd className="truncate text-zinc-300">{invitation.email}</dd>
        </div>
        {detail && (
          <div className="flex justify-between gap-3">
            <dt className="text-zinc-500">Role</dt>
            <dd className="truncate text-zinc-300">{detail}</dd>
          </div>
        )}
        {invitation.role === "ADMIN" && (
          <div className="flex justify-between gap-3">
            <dt className="text-zinc-500">Access</dt>
            <dd className="text-emerald-400">Administrator</dd>
          </div>
        )}
      </dl>

      <form onSubmit={submit} className="mt-4 space-y-3">
        <Field label="Your name">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Swagat Gautam"
            autoComplete="name"
            required
          />
        </Field>

        <Field label="Password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            required
          />
        </Field>

        <Field label="Confirm password">
          <Input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
            required
          />
        </Field>

        {error && (
          <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </p>
        )}

        <Button type="submit" variant="primary" className="w-full" size="lg" disabled={loading}>
          {loading ? "Activating…" : "Activate account"}
        </Button>
      </form>
    </>
  );
}
