"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { format, parseISO } from "date-fns";

interface WeeklyChartProps {
  records: Array<{
    date: string;
    duration: number | null;
  }>;
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    const hours = (payload[0].value / 60).toFixed(1);
    return (
      <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs">
        <p className="text-zinc-400">{label}</p>
        <p className="text-emerald-400 font-medium font-mono-dm">{hours}h</p>
      </div>
    );
  }
  return null;
};

export function WeeklyChart({ records }: WeeklyChartProps) {
  const data = records.map((r) => ({
    day: format(new Date(r.date), "EEE"),
    minutes: r.duration ?? 0,
  }));

  return (
    <div className="w-full h-40">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barSize={28} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
          <XAxis
            dataKey="day"
            tick={{ fill: "#71717a", fontSize: 11, fontFamily: "Sora" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tickFormatter={(v) => `${(v / 60).toFixed(0)}h`}
            tick={{ fill: "#3f3f46", fontSize: 10, fontFamily: "DM Mono" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
          <Bar dataKey="minutes" radius={[6, 6, 0, 0]}>
            {data.map((entry, index) => (
              <Cell
                key={`cell-${index}`}
                fill={entry.minutes > 0 ? "rgba(0,255,136,0.7)" : "rgba(63,63,70,0.4)"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
