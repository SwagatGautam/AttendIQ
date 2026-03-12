import { prisma } from "./prisma";
import {
  startOfWeek,
  endOfWeek,
  format,
  differenceInMinutes,
  parseISO,
} from "date-fns";

export async function getTodayAttendance(userId: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return prisma.attendance.findUnique({
    where: {
      userId_date: {
        userId,
        date: today,
      },
    },
  });
}

export async function getWeekAttendance(userId: string, weekDate?: Date) {
  const refDate = weekDate || new Date();
  const weekStart = startOfWeek(refDate, { weekStartsOn: 1 }); // Monday
  const weekEnd = endOfWeek(refDate, { weekStartsOn: 1 }); // Sunday

  const records = await prisma.attendance.findMany({
    where: {
      userId,
      date: {
        gte: weekStart,
        lte: weekEnd,
      },
    },
    orderBy: { date: "asc" },
  });

  const totalMinutes = records.reduce((sum, r) => sum + (r.duration ?? 0), 0);
  const daysWorked = records.filter((r) => r.duration !== null).length;

  return {
    records,
    totalMinutes,
    totalHours: +(totalMinutes / 60).toFixed(2),
    averageDailyMinutes: daysWorked > 0 ? totalMinutes / daysWorked : 0,
    averageDailyHours: daysWorked > 0 ? +(totalMinutes / daysWorked / 60).toFixed(2) : 0,
    weekStart,
    weekEnd,
  };
}

export function formatDuration(minutes: number | null): string {
  if (!minutes) return "-";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
}

export function isLateCheckIn(checkIn: Date): boolean {
  const hours = checkIn.getHours();
  const minutes = checkIn.getMinutes();
  // Late if after 9:30 AM
  return hours > 9 || (hours === 9 && minutes > 30);
}
