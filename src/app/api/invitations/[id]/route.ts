import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { resendInvitation, revokeInvitation } from "@/lib/invitations";

export const dynamic = "force-dynamic";

/** Re-issues the invitation with a fresh token and sends it again. */
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const result = await resendInvitation(params.id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      invitation: result.invitation,
      inviteUrl: result.inviteUrl,
      delivery: result.delivery,
    });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const result = await revokeInvitation(params.id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ message: result.message });
  } catch (err) {
    return serverError(err);
  }
}
