import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { getWeeklyReport } from "@/lib/attendance";
import { weeklyReportToCsv } from "@/lib/csv";
import { prisma } from "@/lib/prisma";
import { resolveWeekKey } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Downloads the weekly report as CSV. */
export async function GET(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const { searchParams } = new URL(req.url);
    const anchor = resolveWeekKey(searchParams.get("week"));

    const requestedUserId = searchParams.get("userId");
    const targetId =
      requestedUserId && gate.user.role === Role.ADMIN ? requestedUserId : gate.user.id;

    const [report, employee] = await Promise.all([
      getWeeklyReport(targetId, anchor),
      prisma.user.findUnique({ where: { id: targetId }, select: { name: true, email: true } }),
    ]);

    if (!employee) {
      return NextResponse.json({ error: "That employee no longer exists." }, { status: 404 });
    }

    const csv = weeklyReportToCsv(report, employee);
    const slug = (employee.name ?? employee.email).replace(/[^a-z0-9]+/gi, "-").toLowerCase();

    // BOM keeps Excel from mangling non-ASCII names.
    return new NextResponse(`﻿${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="attendiq-${slug}-${report.weekStart}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return serverError(err);
  }
}
