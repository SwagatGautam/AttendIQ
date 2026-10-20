import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, readJson, serverError } from "@/lib/api";
import { adminUpdatePerson } from "@/lib/directory";

export const dynamic = "force-dynamic";

/**
 * HR-controlled fields: employee code, department, designation, reporting line,
 * joining date, role and whether the account is active. The library guards
 * against removing the last admin and against reporting cycles.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });

    const str = (key: string) =>
      typeof body[key] === "string" || body[key] === null
        ? (body[key] as string | null)
        : undefined;

    if (body.role !== undefined && body.role !== Role.ADMIN && body.role !== Role.EMPLOYEE) {
      return NextResponse.json({ error: "That is not a valid role." }, { status: 400 });
    }

    const result = await adminUpdatePerson(params.id, gate.user.id, {
      employeeCode: str("employeeCode"),
      department: str("department"),
      designation: str("designation"),
      managerId: str("managerId"),
      joinedAt: str("joinedAt"),
      role: body.role as Role | undefined,
      active: typeof body.active === "boolean" ? body.active : undefined,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ person: result.person, message: "Saved." });
  } catch (err) {
    return serverError(err);
  }
}
