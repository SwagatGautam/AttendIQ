import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { deleteAnnouncement } from "@/lib/announcements";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const removed = await deleteAnnouncement(params.id);
    if (!removed) {
      return NextResponse.json({ error: "That notice is already gone." }, { status: 404 });
    }

    return NextResponse.json({ message: "Notice removed." });
  } catch (err) {
    return serverError(err);
  }
}
