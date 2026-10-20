import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { getOrgOverview } from "@/lib/analytics";
import { policySummary } from "@/lib/config";

export const dynamic = "force-dynamic";

/** Org-wide analytics. Admin-only: it exposes every employee's figures. */
export async function GET(req: NextRequest) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const raw = Number(req.nextUrl.searchParams.get("days"));
    const days = [7, 30, 90].includes(raw) ? raw : 30;

    const overview = await getOrgOverview(days);
    return NextResponse.json({ ...overview, policy: policySummary });
  } catch (err) {
    return serverError(err);
  }
}
