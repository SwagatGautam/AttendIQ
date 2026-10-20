import { NextRequest, NextResponse } from "next/server";
import { requireUser, readJson, serverError } from "@/lib/api";
import { parseLocationPayload } from "@/lib/geo";
import { checkIn } from "@/lib/attendance";
import { formatOfficeTime } from "@/lib/time";
import { GRACE_MINUTES, WORK_START_LABEL } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const parsed = parseLocationPayload(await readJson(req));
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error, code: "location_required" }, { status: 400 });
    }

    const result = await checkIn({ userId: gate.user.id, fix: parsed.fix });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code, ...result.meta },
        { status: result.status }
      );
    }

    const at = result.day.firstCheckIn ? formatOfficeTime(new Date(result.day.firstCheckIn)) : "";
    const message = result.withinGrace
      ? `Checked in at ${at}. You're on time.`
      : `Checked in at ${at} — ${result.lateMinutes} min after ${WORK_START_LABEL} (${GRACE_MINUTES} min grace exceeded).`;

    return NextResponse.json(
      { day: result.day, distance: result.distance, withinGrace: result.withinGrace, message },
      { status: 201 }
    );
  } catch (err) {
    return serverError(err);
  }
}
