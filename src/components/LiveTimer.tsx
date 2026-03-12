"use client";

import { useState, useEffect } from "react";
import { differenceInSeconds, differenceInMinutes } from "date-fns";

interface LiveTimerProps {
  checkIn: string;
}

export function LiveTimer({ checkIn }: LiveTimerProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const checkInDate = new Date(checkIn);
    const update = () => {
      setElapsed(differenceInSeconds(new Date(), checkInDate));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [checkIn]);

  const h = Math.floor(elapsed / 3600);
  const m = Math.floor((elapsed % 3600) / 60);
  const s = elapsed % 60;

  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div className="font-mono-dm text-4xl font-medium text-white tracking-tight">
      <span>{pad(h)}</span>
      <span className="colon-blink text-emerald-500">:</span>
      <span>{pad(m)}</span>
      <span className="colon-blink text-emerald-500">:</span>
      <span>{pad(s)}</span>
    </div>
  );
}
