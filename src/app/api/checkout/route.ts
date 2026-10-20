import { NextRequest, NextResponse } from "next/server";
import { requireUser, readJson, serverError } from "@/lib/api";
import { parseLocationPayload } from "@/lib/geo";
import { checkOut } from "@/lib/attendance";
import { formatDuration, formatOfficeTime } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const parsed = parseLocationPayload(await readJson(req));
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error, code: "location_required" }, { status: 400 });
    }

    const result = await checkOut({ userId: gate.user.id, fix: parsed.fix });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code, ...result.meta },
        { status: result.status }
      );
    }

    const at = result.day.lastCheckOut ? formatOfficeTime(new Date(result.day.lastCheckOut)) : "";
    const parts = [`Checked out at ${at}.`, `Session: ${formatDuration(result.sessionMinutes)}.`];
    if (result.day.overtimeMinutes > 0) {
      parts.push(`Overtime: ${formatDuration(result.day.overtimeMinutes)}.`);
    } else if (result.day.earlyLeaveMinutes > 0) {
      parts.push(`Left ${formatDuration(result.day.earlyLeaveMinutes)} early.`);
    }
    if (result.offsite) parts.push("Recorded off-site.");

    return NextResponse.json({
      day: result.day,
      sessionMinutes: result.sessionMinutes,
      offsite: result.offsite,
      distance: result.distance,
      message: parts.join(" "),
    });
  } catch (err) {
    return serverError(err);
  }
}
