"use client";

import { useEffect, useState } from "react";

interface LiveTimerProps {
  /** Minutes already banked from sessions closed earlier today. */
  baseMinutes: number;
  /** ISO timestamp of the open session, or null when nothing is running. */
  runningSince: string | null;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Shows total time on the clock today: completed sessions plus the one
 * currently running, so a lunch break does not reset the number.
 */
export function LiveTimer({ baseMinutes, runningSince }: LiveTimerProps) {
  const [seconds, setSeconds] = useState(() => baseMinutes * 60);

  useEffect(() => {
    const baseSeconds = baseMinutes * 60;

    if (!runningSince) {
      setSeconds(baseSeconds);
      return;
    }

    const startedAt = new Date(runningSince).getTime();
    const tick = () => {
      const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      setSeconds(baseSeconds + elapsed);
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [baseMinutes, runningSince]);

  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const live = runningSince !== null;

  return (
    <div
      className={`font-mono-dm text-4xl sm:text-5xl font-medium tracking-tight ${
        live ? "text-white" : "text-zinc-400"
      }`}
    >
      <span>{pad(h)}</span>
      <span className={live ? "colon-blink text-emerald-500" : "text-zinc-700"}>:</span>
      <span>{pad(m)}</span>
      <span className={live ? "colon-blink text-emerald-500" : "text-zinc-700"}>:</span>
      <span>{pad(s)}</span>
    </div>
  );
}
