import { NextResponse } from "next/server";
import { requireUser, serverError } from "@/lib/api";
import { getTodayView } from "@/lib/attendance";
import { getActiveOffice } from "@/lib/office";
import { policySummary } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * Everything the dashboard needs for the current day: the day record, the
 * geofence to check against, and the policy in force.
 */
export async function GET() {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const [{ dateKey, day }, office] = await Promise.all([
      getTodayView(gate.user.id),
      getActiveOffice(),
    ]);

    return NextResponse.json({
      date: dateKey,
      day,
      policy: policySummary,
      role: gate.user.role,
      office: office
        ? {
            id: office.id,
            name: office.name,
            address: office.address,
            latitude: office.latitude,
            longitude: office.longitude,
            radiusMeters: office.radiusMeters,
          }
        : null,
    });
  } catch (err) {
    return serverError(err);
  }
}
