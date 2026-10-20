import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, readJson, serverError } from "@/lib/api";
import { getActiveOffice, setActiveOffice } from "@/lib/office";
import { DEFAULT_OFFICE_RADIUS_METERS, MAX_ACCURACY_METERS } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const office = await getActiveOffice();

    return NextResponse.json({
      configured: office !== null,
      canEdit: gate.user.role === Role.ADMIN,
      defaultRadiusMeters: DEFAULT_OFFICE_RADIUS_METERS,
      maxAccuracyMeters: MAX_ACCURACY_METERS,
      office,
    });
  } catch (err) {
    return serverError(err);
  }
}

/**
 * Pins the office geofence to the coordinates the caller's browser reported.
 * Admin-only — whoever can move this pin can authorise check-ins anywhere.
 */
export async function POST(req: NextRequest) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ error: "A location payload is required." }, { status: 400 });
    }

    const { latitude, longitude, radiusMeters, name, address, accuracy } = body;

    if (typeof latitude !== "number" || typeof longitude !== "number") {
      return NextResponse.json(
        { error: "Coordinates are required. Allow location access and try again." },
        { status: 400 }
      );
    }

    // A pin captured from a very fuzzy fix would silently mis-place the fence
    // for everyone, so refuse it rather than store it.
    if (typeof accuracy === "number" && accuracy > MAX_ACCURACY_METERS) {
      return NextResponse.json(
        {
          error: `That reading is only accurate to ±${Math.round(
            accuracy
          )} m. Get a stronger signal before pinning the office.`,
        },
        { status: 400 }
      );
    }

    const result = await setActiveOffice({
      latitude,
      longitude,
      radiusMeters: typeof radiusMeters === "number" ? radiusMeters : undefined,
      name: typeof name === "string" ? name : undefined,
      address: typeof address === "string" ? address : null,
      userId: gate.user.id,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ office: result.office, configured: true }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}
