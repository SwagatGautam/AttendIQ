"use client";

import Link from "next/link";
import { AppShell } from "./AppShell";
import type { Policy } from "./types";
import { IconMail, IconMapPin, IconMegaphone, IconSun, IconUsers } from "./icons";
import { Card, CardHeader } from "./ui";

const LINKS = [
  {
    href: "/settings/invitations",
    label: "Invitations",
    blurb: "Invite people by email. They set their own password and land with a filled-in profile.",
    icon: IconMail,
  },
  {
    href: "/settings/office",
    label: "Office location",
    blurb: "Pin the geofence every check-in is measured against.",
    icon: IconMapPin,
  },
  {
    href: "/settings/holidays",
    label: "Holiday calendar",
    blurb: "Days off for everyone. Excluded from expected hours and never charged as leave.",
    icon: IconSun,
  },
  {
    href: "/settings/notices",
    label: "Notice board",
    blurb: "Post announcements to everyone's dashboard.",
    icon: IconMegaphone,
  },
  {
    href: "/directory",
    label: "People",
    blurb: "Employee codes, departments, reporting lines, roles and access.",
    icon: IconUsers,
  },
];

export default function SettingsHubClient({ policy }: { policy: Policy }) {
  return (
    <AppShell
      isAdmin
      title="Settings"
      subtitle="Administration for the whole workspace."
      timezone={policy.timezone}
    >
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <div className="grid gap-3 sm:grid-cols-2">
            {LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <Link key={link.href} href={link.href}>
                  <div className="h-full rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4 transition-colors hover:border-zinc-700 hover:bg-zinc-900/70">
                    <Icon size={18} className="text-emerald-400" />
                    <p className="mt-2 text-sm font-medium text-zinc-100">{link.label}</p>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-500">{link.blurb}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="space-y-4 xl:col-span-5">
          <Card>
            <CardHeader
              title="Attendance policy"
              hint="Set with environment variables, applied everywhere."
            />
            <dl className="divide-y divide-zinc-800/60 text-sm">
              <Row label="Working hours" value={`${policy.workStart} – ${policy.workEnd}`} />
              <Row
                label="Grace period"
                value={`${policy.graceMinutes} min (until ${policy.graceCutoff})`}
              />
              <Row label="Half-day below" value={`${policy.halfDayMinutes / 60} hours`} />
              <Row
                label="Working days"
                value={policy.workingDays
                  .map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d])
                  .join(", ")}
              />
              <Row label="Timezone" value={policy.timezone} />
              <Row label="Max GPS error" value={`±${policy.maxAccuracyMeters} m`} />
            </dl>
          </Card>

          <Card>
            <CardHeader title="Leave policy" />
            <dl className="divide-y divide-zinc-800/60 text-sm">
              <Row label="Annual leave" value={`${policy.leave.annualQuota} days a year`} />
              <Row label="Sick leave" value={`${policy.leave.sickQuota} days a year`} />
              <Row label="Monthly cap" value={`${policy.leave.monthlyCap} days a month`} />
              <Row
                label="Unpaid leave"
                value={policy.leave.unpaidExempt ? "Outside every quota" : "Counts to the cap"}
              />
              <Row label="Approval" value="Automatic on submission" />
              <Row label="Backdating" value={`Up to ${policy.leave.maxBackdateDays} days`} />
              <Row
                label="Corrections"
                value={`Open for ${policy.leave.regularizationBackdateDays} days`}
              />
            </dl>
            <p className="mt-3 text-xs leading-relaxed text-zinc-600">
              Weekends and company holidays inside a leave range are never charged, so a Friday to
              Monday absence costs two days rather than four.
            </p>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="shrink-0 text-zinc-500">{label}</dt>
      <dd className="truncate text-right font-mono-dm text-xs text-zinc-200">{value}</dd>
    </div>
  );
}
