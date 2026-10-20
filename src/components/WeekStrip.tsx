"use client";

import { stateStyle } from "@/lib/format";
import type { DayView } from "./types";

/** Compact Mon→Sun status row for the dashboard sidebar. */
export function WeekStrip({ days }: { days: DayView[] }) {
  return (
    <div className="flex items-end justify-between gap-1">
      {days.map((day) => {
        const style = stateStyle(day.state, {
          isWorkingDay: day.isWorkingDay,
          isFuture: day.isFuture,
        });

        return (
          <div key={day.date} className="flex flex-col items-center gap-2 flex-1 min-w-0">
            <span
              title={`${day.weekday} — ${style.label}`}
              className={`w-full h-8 rounded-md border flex items-center justify-center ${style.badge}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
            </span>
            <span className="text-[10px] text-zinc-600 font-mono-dm">{day.weekday[0]}</span>
          </div>
        );
      })}
    </div>
  );
}
