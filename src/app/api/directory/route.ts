import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { getDirectory, getUpcomingCelebrations } from "@/lib/directory";

export const dynamic = "force-dynamic";

/**
 * The people list. Everyone can see who they work with; only admins can see
 * deactivated accounts, and only admins get the edit affordances.
 */
export async function GET(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const isAdmin = gate.user.role === Role.ADMIN;
    const includeInactive = isAdmin && req.nextUrl.searchParams.get("includeInactive") === "true";

    const [directory, celebrations] = await Promise.all([
      getDirectory({ includeInactive }),
      getUpcomingCelebrations(45),
    ]);

    return NextResponse.json({
      ...directory,
      celebrations,
      canEdit: isAdmin,
      viewerId: gate.user.id,
    });
  } catch (err) {
    return serverError(err);
  }
}
