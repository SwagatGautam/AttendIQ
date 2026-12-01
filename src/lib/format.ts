import { formatInTimeZone } from "date-fns-tz";

/**
 * Client-safe formatting. The timezone is always passed in explicitly — it
 * comes from the server's policy payload, so the browser's own zone can never
 * change how an office time reads.
 */

export function formatTimeIn(iso: string | null, timezone: string, pattern = "h:mm a"): string {
  if (!iso) return "—";
  return formatInTimeZone(new Date(iso), timezone, pattern);
}

/** Formats a "YYYY-MM-DD" calendar key, which carries no time or zone. */
export function formatDateKey(dateKey: string, pattern = "EEE, MMM d"): string {
  return formatInTimeZone(new Date(`${dateKey}T00:00:00.000Z`), "UTC", pattern);
}

export function formatDuration(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "—";
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Decimal hours for compact stat tiles, e.g. 7.5 */
export function toHours(minutes: number): number {
  return Math.round((minutes / 60) * 10) / 10;
}

export function formatMeters(meters: number | null | undefined): string {
  if (meters === null || meters === undefined) return "—";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export type DayState =
  | "PRESENT"
  | "LATE"
  | "HALF_DAY"
  | "ABSENT"
  | "NO_RECORD"
  | "IN_PROGRESS"
  | "HOLIDAY"
  | "ON_LEAVE";

export interface StateStyle {
  label: string;
  text: string;
  dot: string;
  badge: string;
}

const MUTED: StateStyle = {
  label: "Day off",
  text: "text-zinc-600",
  dot: "bg-zinc-700",
  badge: "bg-zinc-900/60 border-zinc-800 text-zinc-600",
};

/** Single source of truth for how each day state is presented. */
export function stateStyle(
  state: DayState,
  opts: { isWorkingDay?: boolean; isFuture?: boolean } = {}
): StateStyle {
  // A booked future day still reads as leave — that is the point of booking it.
  if (opts.isFuture && state !== "ON_LEAVE" && state !== "HOLIDAY") {
    return { ...MUTED, label: "Upcoming" };
  }

  if (state === "NO_RECORD" && opts.isWorkingDay === false) {
    return MUTED;
  }

  switch (state) {
    case "HOLIDAY":
      return {
        label: "Holiday",
        text: "text-teal-300",
        dot: "bg-teal-400",
        badge: "bg-teal-500/10 border-teal-500/30 text-teal-300",
      };
    case "ON_LEAVE":
      return {
        label: "On leave",
        text: "text-indigo-300",
        dot: "bg-indigo-400",
        badge: "bg-indigo-500/10 border-indigo-500/30 text-indigo-300",
      };
    case "IN_PROGRESS":
      return {
        label: "Working",
        text: "text-emerald-400",
        dot: "bg-emerald-400",
        badge: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400",
      };
    case "PRESENT":
      return {
        label: "Present",
        text: "text-sky-400",
        dot: "bg-sky-400",
        badge: "bg-sky-500/10 border-sky-500/30 text-sky-400",
      };
    case "LATE":
      return {
        label: "Late",
        text: "text-amber-400",
        dot: "bg-amber-400",
        badge: "bg-amber-500/10 border-amber-500/30 text-amber-400",
      };
    case "HALF_DAY":
      return {
        label: "Half day",
        text: "text-violet-400",
        dot: "bg-violet-400",
        badge: "bg-violet-500/10 border-violet-500/30 text-violet-400",
      };
    case "ABSENT":
    case "NO_RECORD":
    default:
      return {
        label: "Absent",
        text: "text-red-400",
        dot: "bg-red-400",
        badge: "bg-red-500/10 border-red-500/30 text-red-400",
      };
  }
}
