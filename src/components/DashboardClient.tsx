"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession, signOut } from "next-auth/react";
import { format, parseISO } from "date-fns";
import { LiveTimer } from "@/components/LiveTimer";
import { WeeklyChart } from "@/components/WeeklyChart";

interface AttendanceRecord {
  id: string;
  checkIn: string;
  checkOut: string | null;
  duration: number | null;
  date: string;
}

interface WeekData {
  records: AttendanceRecord[];
  totalHours: number;
  averageDailyHours: number;
}

interface TodayData {
  record: AttendanceRecord | null;
  status: "not_checked_in" | "working" | "completed";
  isLate: boolean;
}

function formatTime(dateStr: string) {
  return format(new Date(dateStr), "h:mm a");
}

function formatDuration(minutes: number | null) {
  if (!minutes) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
}

export default function DashboardClient() {
  const { data: session } = useSession();
  const [today, setToday] = useState<TodayData | null>(null);
  const [week, setWeek] = useState<WeekData | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  const showToast = (msg: string, type: "success" | "error") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchData = useCallback(async () => {
    const [todayRes, weekRes] = await Promise.all([
      fetch("/api/attendance/today"),
      fetch("/api/attendance/week"),
    ]);
    const todayData = await todayRes.json();
    const weekData = await weekRes.json();
    setToday(todayData);
    setWeek(weekData);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleCheckIn = async () => {
    setActionLoading(true);
    try {
      const res = await fetch("/api/checkin", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast("Checked in successfully! Have a great day 🚀", "success");
      await fetchData();
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckOut = async () => {
    setActionLoading(true);
    try {
      const res = await fetch("/api/checkout", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast("Checked out. Great work today! ✅", "success");
      await fetchData();
    } catch (err: any) {
      showToast(err.message, "error");
    } finally {
      setActionLoading(false);
    }
  };

  const statusConfig = {
    not_checked_in: {
      label: "Not Started",
      color: "text-zinc-500",
      dot: "bg-zinc-600",
      badge: "bg-zinc-900 border-zinc-800 text-zinc-400",
    },
    working: {
      label: "Working",
      color: "text-emerald-400",
      dot: "bg-emerald-400",
      badge: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400",
    },
    completed: {
      label: "Day Complete",
      color: "text-sky-400",
      dot: "bg-sky-400",
      badge: "bg-sky-500/10 border-sky-500/30 text-sky-400",
    },
  };

  const cfg = today ? statusConfig[today.status] : statusConfig.not_checked_in;

  return (
    <div className="min-h-screen bg-zinc-950 font-sora">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-5 py-3 rounded-xl text-sm font-medium border animate-fade-up ${
            toast.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
              : "bg-red-500/10 border-red-500/30 text-red-400"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Nav */}
      <header className="border-b border-zinc-900 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z" fill="#00ff88"/>
              </svg>
            </div>
            <span className="font-bold text-white text-lg tracking-tight">
              Attend<span className="text-emerald-400">IQ</span>
            </span>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-sm text-zinc-300">{session?.user?.name}</p>
              <p className="text-xs text-zinc-600">{session?.user?.email}</p>
            </div>
            <button
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="text-zinc-500 hover:text-zinc-300 text-sm transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        {/* Date header */}
        <div className="animate-fade-up stagger-1">
          <p className="text-xs text-zinc-600 uppercase tracking-widest font-mono-dm">
            {format(new Date(), "EEEE, MMMM d, yyyy")}
          </p>
        </div>

        {/* Main status card */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Status + Timer */}
          <div className="lg:col-span-2 glass rounded-2xl p-6 animate-fade-up stagger-2">
            <div className="flex items-start justify-between mb-6">
              <div>
                <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium ${cfg.badge}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} ${today?.status === "working" ? "animate-pulse-dot" : ""}`} />
                  {cfg.label}
                  {today?.isLate && today.status !== "not_checked_in" && (
                    <span className="text-orange-400 ml-1">· Late</span>
                  )}
                </div>
              </div>
              {today?.record?.checkIn && (
                <div className="text-right">
                  <p className="text-xs text-zinc-600 uppercase tracking-wider mb-1">Check-in</p>
                  <p className="font-mono-dm text-sm text-zinc-300">{formatTime(today.record.checkIn)}</p>
                </div>
              )}
            </div>

            {/* Timer or idle */}
            <div className="mb-8">
              {today?.status === "working" && today.record?.checkIn ? (
                <>
                  <p className="text-xs text-zinc-600 uppercase tracking-wider mb-2">Time elapsed</p>
                  <LiveTimer checkIn={today.record.checkIn} />
                </>
              ) : today?.status === "completed" && today.record?.duration ? (
                <>
                  <p className="text-xs text-zinc-600 uppercase tracking-wider mb-2">Total worked</p>
                  <div className="font-mono-dm text-4xl font-medium text-white tracking-tight">
                    {formatDuration(today.record.duration)}
                  </div>
                  <div className="flex items-center gap-4 mt-3 text-sm text-zinc-500">
                    <span>{today.record.checkIn && formatTime(today.record.checkIn)} → {today.record.checkOut && formatTime(today.record.checkOut)}</span>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs text-zinc-600 uppercase tracking-wider mb-2">Awaiting check-in</p>
                  <div className="font-mono-dm text-4xl font-medium text-zinc-700 tracking-tight">
                    00<span className="text-zinc-800">:</span>00<span className="text-zinc-800">:</span>00
                  </div>
                </>
              )}
            </div>

            {/* Action buttons */}
            <div className="flex gap-3">
              <button
                onClick={handleCheckIn}
                disabled={actionLoading || today?.status !== "not_checked_in"}
                className="flex-1 py-3 rounded-xl bg-emerald-500 text-zinc-950 font-semibold text-sm hover:bg-emerald-400 active:scale-[0.98] transition-all disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-emerald-500"
              >
                {actionLoading ? "…" : "Check In"}
              </button>
              <button
                onClick={handleCheckOut}
                disabled={actionLoading || today?.status !== "working"}
                className="flex-1 py-3 rounded-xl border border-zinc-700 text-zinc-300 font-semibold text-sm hover:bg-zinc-900 active:scale-[0.98] transition-all disabled:opacity-30 disabled:cursor-not-allowed"
              >
                {actionLoading ? "…" : "Check Out"}
              </button>
            </div>
          </div>

          {/* Weekly stats */}
          <div className="space-y-4">
            <div className="glass rounded-2xl p-5 animate-fade-up stagger-3">
              <p className="text-xs text-zinc-600 uppercase tracking-wider mb-2">This Week</p>
              <p className="font-mono-dm text-3xl font-medium text-white">
                {week?.totalHours ?? "—"}<span className="text-lg text-zinc-500">h</span>
              </p>
              <p className="text-xs text-zinc-600 mt-1">total hours</p>
            </div>
            <div className="glass rounded-2xl p-5 animate-fade-up stagger-4">
              <p className="text-xs text-zinc-600 uppercase tracking-wider mb-2">Daily Avg</p>
              <p className="font-mono-dm text-3xl font-medium text-white">
                {week?.averageDailyHours ?? "—"}<span className="text-lg text-zinc-500">h</span>
              </p>
              <p className="text-xs text-zinc-600 mt-1">per day worked</p>
            </div>
            <div className="glass rounded-2xl p-5 animate-fade-up stagger-5">
              <p className="text-xs text-zinc-600 uppercase tracking-wider mb-2">Days Worked</p>
              <p className="font-mono-dm text-3xl font-medium text-white">
                {week?.records.filter((r) => r.duration).length ?? "—"}
                <span className="text-lg text-zinc-500"> / 5</span>
              </p>
              <p className="text-xs text-zinc-600 mt-1">this week</p>
            </div>
          </div>
        </div>

        {/* Weekly chart */}
        {week && week.records.length > 0 && (
          <div className="glass rounded-2xl p-6 animate-fade-up stagger-5">
            <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4">Weekly Overview</h2>
            <WeeklyChart records={week.records} />
          </div>
        )}

        {/* Attendance table */}
        <div className="glass rounded-2xl overflow-hidden animate-fade-up stagger-5">
          <div className="px-6 py-4 border-b border-zinc-900">
            <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-wider">
              Weekly Attendance Log
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-zinc-900">
                  {["Date", "Check-in", "Check-out", "Duration"].map((h) => (
                    <th
                      key={h}
                      className="px-6 py-3 text-left text-xs font-medium text-zinc-600 uppercase tracking-wider"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-900/60">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-zinc-600 text-sm">
                      Loading…
                    </td>
                  </tr>
                ) : !week?.records.length ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-zinc-600 text-sm">
                      No attendance records this week.
                    </td>
                  </tr>
                ) : (
                  week.records.map((record) => (
                    <tr key={record.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4 text-sm text-zinc-300">
                        {format(new Date(record.date), "EEE, MMM d")}
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-mono-dm text-sm text-emerald-400">
                          {formatTime(record.checkIn)}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {record.checkOut ? (
                          <span className="font-mono-dm text-sm text-zinc-300">
                            {formatTime(record.checkOut)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse-dot" />
                            Active
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-mono-dm text-sm text-zinc-400">
                          {formatDuration(record.duration)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
