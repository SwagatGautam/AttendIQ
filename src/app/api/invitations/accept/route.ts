import { NextRequest, NextResponse } from "next/server";
import { readJson, serverError } from "@/lib/api";
import { acceptInvitation } from "@/lib/invitations";

export const dynamic = "force-dynamic";

/**
 * Redeems an invitation. Deliberately unauthenticated — the token is the
 * credential, and the caller has no account yet by definition.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (
      !body ||
      typeof body.token !== "string" ||
      typeof body.name !== "string" ||
      typeof body.password !== "string"
    ) {
      return NextResponse.json(
        { error: "A name and password are required." },
        { status: 400 }
      );
    }

    const result = await acceptInvitation({
      token: body.token,
      name: body.name,
      password: body.password,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    // The email is echoed back so the page can sign in without asking the new
    // joiner to retype an address they never chose.
    return NextResponse.json({ email: result.email }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}
