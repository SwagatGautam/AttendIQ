"use client";

/**
 * The application frame.
 *
 * The previous layout centred a 1152px column, which on any real monitor left
 * a third of the screen empty on each side while the content itself scrolled.
 * Navigation now lives in a fixed rail — vertical space is cheap, horizontal
 * space was being wasted — and the content region spans whatever is left, with
 * one wide ceiling so text lines stay readable on an ultrawide.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import {
  IconAlert,
  IconCalendar,
  IconChart,
  IconClock,
  IconHome,
  IconLogOut,
  IconMenu,
  IconPlane,
  IconSettings,
  IconUser,
  IconUsers,
  IconWrench,
  IconX,
} from "./icons";
import { Avatar } from "./ui";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div
        className={`${
          compact ? "h-7 w-7 rounded-lg" : "h-10 w-10 rounded-xl"
        } flex shrink-0 items-center justify-center border border-emerald-500/30 bg-emerald-500/15`}
      >
        <svg width={compact ? 15 : 20} height={compact ? 15 : 20} viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"
            fill="#00ff88"
          />
        </svg>
      </div>
      <span
        className={`font-sora font-bold tracking-tight text-white ${
          compact ? "text-base" : "text-2xl"
        }`}
      >
        Attend<span className="text-emerald-400">IQ</span>
      </span>
    </div>
  );
}

interface NavItem {
  href: string;
  label: string;
  icon: (p: { size?: number; className?: string }) => JSX.Element;
}

const WORKSPACE: NavItem[] = [
  { href: "/dashboard", label: "Today", icon: IconHome },
  { href: "/reports", label: "My week", icon: IconClock },
  { href: "/leave", label: "Time off", icon: IconPlane },
  { href: "/corrections", label: "Corrections", icon: IconWrench },
  { href: "/calendar", label: "Calendar", icon: IconCalendar },
  { href: "/directory", label: "Directory", icon: IconUsers },
];

const ADMIN: NavItem[] = [
  { href: "/team", label: "Team", icon: IconUsers },
  { href: "/insights", label: "Insights", icon: IconChart },
  { href: "/settings", label: "Settings", icon: IconSettings },
];

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  item,
  pathname,
  onNavigate,
}: {
  item: NavItem;
  pathname: string;
  onNavigate?: () => void;
}) {
  const active = isActive(pathname, item.href);
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[13px] transition-colors ${
        active
          ? "bg-zinc-800/80 text-white"
          : "text-zinc-500 hover:bg-zinc-800/40 hover:text-zinc-200"
      }`}
    >
      <Icon size={16} className={active ? "text-emerald-400" : "text-zinc-600 group-hover:text-zinc-400"} />
      {item.label}
    </Link>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-2.5 pb-1 pt-4 text-[10px] font-medium uppercase tracking-[0.16em] text-zinc-700">
      {children}
    </p>
  );
}

function SidebarBody({
  isAdmin,
  pathname,
  onNavigate,
}: {
  isAdmin: boolean;
  pathname: string;
  onNavigate?: () => void;
}) {
  const { data: session } = useSession();
  const email = session?.user?.email ?? "";
  const name = session?.user?.name ?? null;

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 py-4">
        <Link href="/dashboard" onClick={onNavigate}>
          <Logo compact />
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-4">
        <SectionLabel>Workspace</SectionLabel>
        <div className="space-y-0.5">
          {WORKSPACE.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
          ))}
        </div>

        {isAdmin && (
          <>
            <SectionLabel>Administration</SectionLabel>
            <div className="space-y-0.5">
              {ADMIN.map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
              ))}
            </div>
          </>
        )}
      </nav>

      <div className="border-t border-zinc-800/80 p-2">
        <Link
          href="/profile"
          onClick={onNavigate}
          className={`flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors ${
            isActive(pathname, "/profile") ? "bg-zinc-800/80" : "hover:bg-zinc-800/40"
          }`}
        >
          <Avatar name={name} email={email} size={28} />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[13px] text-zinc-200">{name ?? "Profile"}</span>
            <span className="block truncate text-[11px] text-zinc-600">{email}</span>
          </span>
          <IconUser size={14} className="shrink-0 text-zinc-700" />
        </Link>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="mt-0.5 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[13px] text-zinc-500 transition-colors hover:bg-zinc-800/40 hover:text-zinc-200"
        >
          <IconLogOut size={16} className="text-zinc-600" />
          Sign out
        </button>
      </div>
    </div>
  );
}

/** Wall-clock time in the office timezone, ticking once a minute. */
function OfficeClock({ timezone }: { timezone: string }) {
  const [now, setNow] = useState<string | null>(null);

  useEffect(() => {
    const render = () =>
      setNow(
        new Intl.DateTimeFormat("en-US", {
          timeZone: timezone,
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }).format(new Date())
      );

    render();
    const id = setInterval(render, 30_000);
    return () => clearInterval(id);
  }, [timezone]);

  // Rendered only after mount: the server and the browser can disagree about
  // the minute, and a hydration mismatch on a clock is not worth the warning.
  if (!now) return null;

  return (
    <span className="hidden items-center gap-1.5 text-xs text-zinc-500 sm:inline-flex">
      <IconClock size={13} className="text-zinc-600" />
      <span className="font-mono-dm text-zinc-400">{now}</span>
      <span className="text-zinc-700">{timezone.split("/")[1]?.replace("_", " ") ?? timezone}</span>
    </span>
  );
}

export function AppShell({
  isAdmin = false,
  title,
  subtitle,
  actions,
  timezone,
  banner,
  children,
}: {
  isAdmin?: boolean;
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  timezone?: string;
  banner?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // A route change must never leave the mobile drawer covering the page.
  useEffect(() => setDrawerOpen(false), [pathname]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-200">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 border-r border-zinc-800/80 bg-zinc-950 lg:block">
        <SidebarBody isAdmin={isAdmin} pathname={pathname} />
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-zinc-950/80 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="absolute inset-y-0 left-0 w-60 border-r border-zinc-800 bg-zinc-950">
            <SidebarBody
              isAdmin={isAdmin}
              pathname={pathname}
              onNavigate={() => setDrawerOpen(false)}
            />
          </aside>
        </div>
      )}

      <div className="lg:pl-56">
        <header className="sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <button
              onClick={() => setDrawerOpen(true)}
              className="-ml-1 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100 lg:hidden"
              aria-label="Open navigation"
            >
              {drawerOpen ? <IconX size={18} /> : <IconMenu size={18} />}
            </button>

            <div className="min-w-0 flex-1">
              <h1 className="truncate font-sora text-[15px] font-semibold text-white">{title}</h1>
              {subtitle && (
                <div className="truncate text-xs text-zinc-500">{subtitle}</div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-3">
              {timezone && <OfficeClock timezone={timezone} />}
              {actions}
            </div>
          </div>
          {banner}
        </header>

        <main className="mx-auto w-full max-w-[1800px] px-4 py-5 sm:px-6">{children}</main>
      </div>
    </div>
  );
}

/** A full-width strip under the header, for anything that blocks normal use. */
export function ShellBanner({
  tone = "warn",
  children,
}: {
  tone?: "warn" | "bad" | "info";
  children: React.ReactNode;
}) {
  const toneClass = {
    warn: "border-amber-500/25 bg-amber-500/10 text-amber-200",
    bad: "border-rose-500/25 bg-rose-500/10 text-rose-200",
    info: "border-sky-500/25 bg-sky-500/10 text-sky-200",
  }[tone];

  return (
    <div className={`flex items-center gap-2 border-t px-4 py-2 text-xs sm:px-6 ${toneClass}`}>
      <IconAlert size={14} className="shrink-0" />
      <span className="min-w-0">{children}</span>
    </div>
  );
}
