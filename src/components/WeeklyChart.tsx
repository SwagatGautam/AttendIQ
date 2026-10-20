"use client";

import {
  Bar,
  BarChart,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDuration } from "@/lib/format";
import type { DayView } from "./types";

interface WeeklyChartProps {
  days: DayView[];
  /** Scheduled minutes per day, drawn as a target line. */
  expectedMinutes: number;
}

const COLORS: Record<string, string> = {
  IN_PROGRESS: "rgba(0,255,136,0.75)",
  PRESENT: "rgba(56,189,248,0.75)",
  LATE: "rgba(251,191,36,0.75)",
  HALF_DAY: "rgba(167,139,250,0.75)",
  EMPTY: "rgba(63,63,70,0.35)",
};

function barColor(day: DayView): string {
  if (day.workedMinutes === 0) return COLORS.EMPTY;
  return COLORS[day.state] ?? COLORS.PRESENT;
}

const CustomTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const day = payload[0].payload as { label: string; minutes: number; state: string };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs shadow-xl">
      <p className="text-zinc-400">{day.label}</p>
      <p className="text-emerald-400 font-medium font-mono-dm">
        {day.minutes > 0 ? formatDuration(day.minutes) : "No hours"}
      </p>
    </div>
  );
};

export function WeeklyChart({ days, expectedMinutes }: WeeklyChartProps) {
  const data = days.map((day) => ({
    label: day.weekday,
    minutes: day.workedMinutes,
    state: day.state,
    day,
  }));

  return (
    <div className="w-full h-48">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barSize={30} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <XAxis
            dataKey="label"
            tick={{ fill: "#71717a", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tickFormatter={(v: number) => `${Math.round(v / 60)}h`}
            tick={{ fill: "#52525b", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            width={44}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
          <ReferenceLine
            y={expectedMinutes}
            stroke="rgba(255,255,255,0.18)"
            strokeDasharray="4 4"
            label={{
              value: `${Math.round(expectedMinutes / 60)}h target`,
              position: "insideTopRight",
              fill: "#71717a",
              fontSize: 10,
            }}
          />
          <Bar dataKey="minutes" radius={[6, 6, 0, 0]}>
            {data.map((entry) => (
              <Cell key={entry.day.date} fill={barColor(entry.day)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
