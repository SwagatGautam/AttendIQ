import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { deleteHoliday } from "@/lib/holidays";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const removed = await deleteHoliday(params.id);
    if (!removed) {
      return NextResponse.json({ error: "That holiday is already gone." }, { status: 404 });
    }

    return NextResponse.json({ message: "Holiday removed from the calendar." });
  } catch (err) {
    return serverError(err);
  }
}
