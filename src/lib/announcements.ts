/**
 * The notice board.
 *
 * Deliberately small: a title, a body, a category and an optional expiry.
 * Pinned notices sort first, expired ones disappear on their own so nobody has
 * to remember to take the Diwali notice down in March.
 */

import { AnnouncementCategory } from "@prisma/client";
import { prisma } from "./prisma";

export interface AnnouncementView {
  id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  categoryLabel: string;
  pinned: boolean;
  expiresAt: string | null;
  authorName: string | null;
  createdAt: string;
}

export const CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  GENERAL: "General",
  POLICY: "Policy",
  EVENT: "Event",
  URGENT: "Urgent",
};

type Row = {
  id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  pinned: boolean;
  expiresAt: Date | null;
  createdAt: Date;
  author: { name: string | null; email: string } | null;
};

function toView(row: Row): AnnouncementView {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    category: row.category,
    categoryLabel: CATEGORY_LABELS[row.category],
    pinned: row.pinned,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    authorName: row.author?.name ?? row.author?.email ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listAnnouncements(limit = 20): Promise<AnnouncementView[]> {
  const rows = await prisma.announcement.findMany({
    where: { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    include: { author: { select: { name: true, email: true } } },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: limit,
  });
  return rows.map(toView);
}

export async function createAnnouncement(params: {
  title: string;
  body: string;
  category?: AnnouncementCategory;
  pinned?: boolean;
  expiresAt?: string | null;
  authorId: string;
}): Promise<
  { ok: true; announcement: AnnouncementView } | { ok: false; status: number; error: string }
> {
  const title = params.title?.trim() ?? "";
  const body = params.body?.trim() ?? "";

  if (title.length < 3) return { ok: false, status: 400, error: "Give the notice a title." };
  if (body.length < 3) return { ok: false, status: 400, error: "The notice needs a body." };

  let expiresAt: Date | null = null;
  if (params.expiresAt) {
    const parsed = new Date(params.expiresAt);
    if (Number.isNaN(parsed.getTime())) {
      return { ok: false, status: 400, error: "That expiry date is not valid." };
    }
    expiresAt = parsed;
  }

  const row = await prisma.announcement.create({
    data: {
      title,
      body,
      category: params.category ?? AnnouncementCategory.GENERAL,
      pinned: params.pinned ?? false,
      expiresAt,
      authorId: params.authorId,
    },
    include: { author: { select: { name: true, email: true } } },
  });

  return { ok: true, announcement: toView(row) };
}

export async function deleteAnnouncement(id: string): Promise<boolean> {
  const deleted = await prisma.announcement.deleteMany({ where: { id } });
  return deleted.count > 0;
}
