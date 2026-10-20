import { NextRequest, NextResponse } from "next/server";
import { RegularizationType } from "@prisma/client";
import { requireUser, readJson, serverError } from "@/lib/api";
import { applyForRegularization, listRegularizations } from "@/lib/regularization";
import { REGULARIZATION_MAX_BACKDATE_DAYS } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const requests = await listRegularizations(gate.user.id);
    return NextResponse.json({ requests, maxBackdateDays: REGULARIZATION_MAX_BACKDATE_DAYS });
  } catch (err) {
    return serverError(err);
  }
}

/** Records a day the geofence missed. Auto-approved, fully attributed. */
export async function POST(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ error: "A correction payload is required." }, { status: 400 });
    }

    const { date, type, requestedIn, requestedOut, reason } = body;

    if (typeof date !== "string" || typeof requestedIn !== "string" || typeof requestedOut !== "string") {
      return NextResponse.json({ error: "A date and both times are required." }, { status: 400 });
    }
    if (typeof reason !== "string") {
      return NextResponse.json({ error: "Explain briefly what happened." }, { status: 400 });
    }

    const result = await applyForRegularization({
      userId: gate.user.id,
      date,
      type: type as RegularizationType,
      requestedIn,
      requestedOut,
      reason,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    }

    return NextResponse.json(
      { regularization: result.regularization, message: result.message },
      { status: 201 }
    );
  } catch (err) {
    return serverError(err);
  }
}
