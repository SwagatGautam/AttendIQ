"use client";

import { stateStyle, type DayState } from "@/lib/format";

interface StatusPillProps {
  state: DayState;
  isWorkingDay?: boolean;
  isFuture?: boolean;
  /** Adds a "· 12m late" suffix when lateness was outside the grace window. */
  lateMinutes?: number;
  withinGrace?: boolean;
  size?: "sm" | "md";
}

export function StatusPill({
  state,
  isWorkingDay,
  isFuture,
  lateMinutes = 0,
  withinGrace = true,
  size = "md",
}: StatusPillProps) {
  const style = stateStyle(state, { isWorkingDay, isFuture });
  const showLate = !withinGrace && lateMinutes > 0 && state !== "NO_RECORD";
  const animate = state === "IN_PROGRESS";

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border font-medium whitespace-nowrap ${
        style.badge
      } ${size === "sm" ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs"}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${style.dot} ${animate ? "animate-pulse-dot" : ""}`}
      />
      {style.label}
      {showLate && <span className="text-amber-400/80">· {lateMinutes}m late</span>}
    </span>
  );
}
