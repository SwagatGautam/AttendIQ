import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, readJson, serverError } from "@/lib/api";
import { createHoliday, listHolidays } from "@/lib/holidays";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const year = req.nextUrl.searchParams.get("year");
    const result = await listHolidays(year && /^\d{4}$/.test(year) ? `${year}-01-01` : undefined);

    return NextResponse.json({ ...result, canEdit: gate.user.role === Role.ADMIN });
  } catch (err) {
    return serverError(err);
  }
}

/** Adds a company holiday. Admin-only: it changes everyone's expected hours. */
export async function POST(req: NextRequest) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (!body || typeof body.date !== "string" || typeof body.name !== "string") {
      return NextResponse.json({ error: "A date and a name are required." }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
      return NextResponse.json({ error: "Enter the date as YYYY-MM-DD." }, { status: 400 });
    }

    const result = await createHoliday({
      date: body.date,
      name: body.name,
      description: typeof body.description === "string" ? body.description : null,
      optional: body.optional === true,
      createdById: gate.user.id,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ holiday: result.holiday }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}
