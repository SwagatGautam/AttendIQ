import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, readJson, serverError } from "@/lib/api";
import { createInvitation, listInvitations } from "@/lib/invitations";
import { EMAIL_ENABLED, EMAIL_FROM, EMAIL_TRANSPORT } from "@/lib/email";

export const dynamic = "force-dynamic";

/** Every outstanding and historical invitation. Admin-only: it lists emails. */
export async function GET() {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const invitations = await listInvitations();
    return NextResponse.json({
      invitations,
      emailEnabled: EMAIL_ENABLED,
      emailFrom: EMAIL_ENABLED ? EMAIL_FROM : null,
      emailTransport: EMAIL_TRANSPORT,
    });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (!body || typeof body.email !== "string") {
      return NextResponse.json({ error: "An email address is required." }, { status: 400 });
    }

    const str = (key: string) => (typeof body[key] === "string" ? (body[key] as string) : null);

    const result = await createInvitation(
      {
        email: body.email,
        name: str("name"),
        role: body.role === Role.ADMIN ? Role.ADMIN : Role.EMPLOYEE,
        department: str("department"),
        designation: str("designation"),
        employeeCode: str("employeeCode"),
        managerId: str("managerId"),
        allowRemoteCheckout: body.allowRemoteCheckout === true,
      },
      gate.user.id
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    // The invitation stands whether or not the email got out, so this is a 201
    // either way. `delivery` tells the client which message to show, and the
    // URL is always returned so the admin can pass the link on by hand.
    return NextResponse.json(
      {
        invitation: result.invitation,
        inviteUrl: result.inviteUrl,
        delivery: result.delivery,
      },
      { status: 201 }
    );
  } catch (err) {
    return serverError(err);
  }
}
