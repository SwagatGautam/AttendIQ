"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "./AppShell";
import { ToastHost, useToast } from "./Toast";
import type { AnnouncementView } from "./types";
import { IconMegaphone } from "./icons";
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

const CATEGORIES = [
  { value: "GENERAL", label: "General" },
  { value: "POLICY", label: "Policy" },
  { value: "EVENT", label: "Event" },
  { value: "URGENT", label: "Urgent" },
];

export default function NoticesClient() {
  const [notices, setNotices] = useState<AnnouncementView[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast, showToast, dismiss } = useToast();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("GENERAL");
  const [pinned, setPinned] = useState(false);
  const [expiresAt, setExpiresAt] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/announcements");
    if (res.ok) setNotices((await res.json()).announcements);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body,
          category,
          pinned,
          // A date input gives a plain day; expire at the end of it.
          expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Could not post that notice.");
        return;
      }
      showToast("Notice posted to everyone's dashboard.", "success");
      setTitle("");
      setBody("");
      setPinned(false);
      setExpiresAt("");
      await load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    setRemoving(id);
    try {
      const res = await fetch(`/api/announcements/${id}`, { method: "DELETE" });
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

  return (
    <AppShell
      isAdmin
      title="Notice board"
      subtitle="Posted straight to everyone's dashboard. Expired notices disappear on their own."
    >
      <ToastHost toast={toast} onDismiss={dismiss} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <Card>
            <CardHeader title="Post a notice" />
            <form onSubmit={post} className="space-y-3">
              <Field label="Title">
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Office closed for maintenance"
                  required
                  minLength={3}
                />
              </Field>

              <Field label="Message">
                <Textarea
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="The building will be closed on Friday. Work from home that day — file it as a correction if your check-in is affected."
                  required
                  minLength={3}
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Category">
                  <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Expires" hint="Optional.">
                  <Input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                  />
                </Field>
              </div>

              <label className="flex items-center gap-2.5 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
                <span className="text-xs text-zinc-400">Pin to the top of the board</span>
              </label>

              {error && (
                <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </p>
              )}

              <Button type="submit" variant="primary" className="w-full" disabled={saving}>
                {saving ? "Posting…" : "Post notice"}
              </Button>
            </form>
          </Card>
        </div>

        <div className="xl:col-span-7">
          <Card padded={false}>
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2.5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Live notices
              </h2>
              <span className="text-xs text-zinc-600">{notices?.length ?? 0}</span>
            </div>

            {!notices ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ) : notices.length === 0 ? (
              <EmptyState
                icon={<IconMegaphone size={22} />}
                title="Nothing posted."
                body="Notices appear on every dashboard until they expire."
              />
            ) : (
              <ul className="divide-y divide-zinc-800/60">
                {notices.map((notice) => (
                  <li key={notice.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          {notice.pinned && <Badge tone="warn">Pinned</Badge>}
                          <Badge tone={notice.category === "URGENT" ? "bad" : "neutral"}>
                            {notice.categoryLabel}
                          </Badge>
                          {notice.expiresAt && (
                            <span className="text-[11px] text-zinc-600">
                              expires {new Date(notice.expiresAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium text-zinc-100">{notice.title}</p>
                        <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-zinc-500">
                          {notice.body}
                        </p>
                        {notice.authorName && (
                          <p className="mt-1.5 text-[11px] text-zinc-700">
                            posted by {notice.authorName}
                          </p>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => remove(notice.id)}
                        disabled={removing === notice.id}
                        className="shrink-0"
                      >
                        {removing === notice.id ? "…" : "Remove"}
                      </Button>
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
