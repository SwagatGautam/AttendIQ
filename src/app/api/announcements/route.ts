import { NextRequest, NextResponse } from "next/server";
import { AnnouncementCategory, Role } from "@prisma/client";
import { requireUser, readJson, serverError } from "@/lib/api";
import { createAnnouncement, listAnnouncements } from "@/lib/announcements";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const announcements = await listAnnouncements();
    return NextResponse.json({ announcements, canPost: gate.user.role === Role.ADMIN });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (!body || typeof body.title !== "string" || typeof body.body !== "string") {
      return NextResponse.json({ error: "A title and a body are required." }, { status: 400 });
    }

    const category =
      typeof body.category === "string" &&
      (Object.values(AnnouncementCategory) as string[]).includes(body.category)
        ? (body.category as AnnouncementCategory)
        : AnnouncementCategory.GENERAL;

    const result = await createAnnouncement({
      title: body.title,
      body: body.body,
      category,
      pinned: body.pinned === true,
      expiresAt: typeof body.expiresAt === "string" ? body.expiresAt : null,
      authorId: gate.user.id,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ announcement: result.announcement }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}
