import { NextRequest, NextResponse } from "next/server";
import { requireUser, readJson, serverError } from "@/lib/api";
import { getPerson, updateOwnProfile } from "@/lib/directory";
import { getLeaveBalance } from "@/lib/leave";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const [person, balance] = await Promise.all([
      getPerson(gate.user.id),
      getLeaveBalance(gate.user.id),
    ]);

    if (!person) {
      return NextResponse.json({ error: "Your account no longer exists." }, { status: 404 });
    }

    return NextResponse.json({ person, balance });
  } catch (err) {
    return serverError(err);
  }
}

/**
 * Self-service profile edits. Deliberately limited to how someone is reached —
 * department, designation, manager and joining date belong to HR, because an
 * org chart people can edit about themselves is not an org chart.
 */
export async function PATCH(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });

    const result = await updateOwnProfile(gate.user.id, {
      name: typeof body.name === "string" ? body.name : undefined,
      phone: typeof body.phone === "string" || body.phone === null ? (body.phone as string | null) : undefined,
      dateOfBirth:
        typeof body.dateOfBirth === "string" || body.dateOfBirth === null
          ? (body.dateOfBirth as string | null)
          : undefined,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ person: result.person, message: "Profile updated." });
  } catch (err) {
    return serverError(err);
  }
}
