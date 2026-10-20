import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { auth } from "./auth";

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  role: Role;
}

/**
 * Resolves the caller, or returns a ready-to-send 401/403.
 * Usage: `const gate = await requireUser(); if ("response" in gate) return gate.response;`
 */
export async function requireUser(
  options: { role?: Role } = {}
): Promise<{ user: SessionUser } | { response: NextResponse }> {
  const session = await auth();

  if (!session?.user?.id) {
    return {
      response: NextResponse.json({ error: "You must be signed in." }, { status: 401 }),
    };
  }

  const user: SessionUser = {
    id: session.user.id,
    email: session.user.email ?? "",
    name: session.user.name ?? null,
    role: session.user.role ?? Role.EMPLOYEE,
  };

  if (options.role === Role.ADMIN && user.role !== Role.ADMIN) {
    return {
      response: NextResponse.json(
        { error: "Administrator access is required." },
        { status: 403 }
      ),
    };
  }

  return { user };
}

/** Parses a JSON body without throwing on malformed input. */
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export function serverError(err: unknown) {
  console.error("[AttendIQ]", err);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}
