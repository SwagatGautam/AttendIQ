import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, readJson, serverError } from "@/lib/api";
import { cancelLeave } from "@/lib/leave";

export const dynamic = "force-dynamic";

/** Withdraws a leave request and returns the days to the balance. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const body = (await readJson(req)) as Record<string, unknown> | null;

    const result = await cancelLeave({
      userId: gate.user.id,
      requestId: params.id,
      reason: typeof body?.reason === "string" ? body.reason : null,
      isAdmin: gate.user.role === Role.ADMIN,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ balance: result.balance, message: result.message });
  } catch (err) {
    return serverError(err);
  }
}
