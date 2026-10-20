"use client";

import Link from "next/link";
import { formatMeters } from "@/lib/format";
import type { LocationState } from "@/lib/useLocation";
import type { Office } from "./types";
import { IconMapPin } from "./icons";
import { Button } from "./ui";

interface LocationCardProps {
  office: Office | null;
  location: LocationState;
  onRefresh: () => void;
  isAdmin: boolean;
}

/**
 * Shows whether the browser's current position would be accepted, before the
 * user commits to pressing Check In. Purely informational — the server repeats
 * this check on every request.
 */
export function LocationCard({ office, location, onRefresh, isAdmin }: LocationCardProps) {
  if (!office) {
    return (
      <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4">
        <div className="flex items-start gap-2.5">
          <IconMapPin size={16} className="mt-0.5 shrink-0 text-amber-400" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-amber-200">No office location set</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              {isAdmin
                ? "Check-in stays locked until the geofence is pinned. Open the office settings while standing at the office to capture it."
                : "Check-in is locked until an administrator pins the office location."}
            </p>
            {isAdmin && (
              <Link
                href="/settings/office"
                className="mt-2 inline-block text-xs font-medium text-emerald-400 hover:text-emerald-300"
              >
                Set office location →
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  const { status, error, distance, inRange, fix } = location;

  const tone =
    status === "error" || inRange === false
      ? { ring: "border-rose-500/25 bg-rose-500/[0.04]", dot: "bg-rose-400", text: "text-rose-300" }
      : inRange === true
        ? {
            ring: "border-emerald-500/25 bg-emerald-500/[0.04]",
            dot: "bg-emerald-400",
            text: "text-emerald-300",
          }
        : { ring: "border-zinc-800/80 bg-zinc-900/40", dot: "bg-zinc-600", text: "text-zinc-400" };

  const headline =
    status === "locating"
      ? "Locating…"
      : status === "error"
        ? "Location unavailable"
        : inRange === true
          ? `At ${office.name}`
          : inRange === false
            ? `Away from ${office.name}`
            : "Location not checked";

  return (
    <div className={`rounded-xl border p-4 ${tone.ring}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`h-1.5 w-1.5 rounded-full ${tone.dot} ${
                status === "locating" ? "animate-pulse-dot" : ""
              }`}
            />
            <p className={`text-sm font-medium ${tone.text}`}>{headline}</p>
          </div>

          {status === "error" && error ? (
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">{error.message}</p>
          ) : (
            <div className="mt-1.5 space-y-0.5">
              <p className="text-xs text-zinc-500">
                {distance === null ? (
                  "Allow location access to verify you are on site."
                ) : (
                  <>
                    <span className="font-mono-dm text-zinc-300">{formatMeters(distance)}</span> from
                    the pin · within <span className="font-mono-dm">{office.radiusMeters} m</span>{" "}
                    allowed
                  </>
                )}
              </p>
              {fix?.accuracy != null && (
                <p className="font-mono-dm text-[11px] text-zinc-600">
                  GPS accuracy ±{Math.round(fix.accuracy)} m
                </p>
              )}
            </div>
          )}
        </div>

        <Button size="sm" variant="ghost" onClick={onRefresh} disabled={status === "locating"}>
          {status === "locating" ? "…" : "Refresh"}
        </Button>
      </div>
    </div>
  );
}
