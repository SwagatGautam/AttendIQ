import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { cancelRegularization } from "@/lib/regularization";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const result = await cancelRegularization({
      userId: gate.user.id,
      id: params.id,
      isAdmin: gate.user.role === Role.ADMIN,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ message: result.message });
  } catch (err) {
    return serverError(err);
  }
}
