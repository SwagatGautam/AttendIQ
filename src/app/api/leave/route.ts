import { NextRequest, NextResponse } from "next/server";
import { HalfDaySlot, LeaveType, Role } from "@prisma/client";
import { requireUser, readJson, serverError } from "@/lib/api";
import { applyForLeave, getLeaveBalance, listLeaveRequests } from "@/lib/leave";
import { leavePolicySummary } from "@/lib/config";

export const dynamic = "force-dynamic";

/** Someone's own leave history and balance. Admins may inspect anyone's. */
export async function GET(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const requested = req.nextUrl.searchParams.get("userId");
    // Only an admin may look at somebody else; for everyone else the parameter
    // is ignored rather than rejected, so a stray link cannot leak a colleague.
    const userId =
      requested && gate.user.role === Role.ADMIN ? requested : gate.user.id;

    const [balance, requests] = await Promise.all([
      getLeaveBalance(userId),
      listLeaveRequests(userId),
    ]);

    return NextResponse.json({ balance, requests, policy: leavePolicySummary });
  } catch (err) {
    return serverError(err);
  }
}

/**
 * Files an application. There is no approval step — every rule that would
 * normally be a manager's call is enforced here instead, and the response is
 * the final answer.
 */
export async function POST(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ error: "A leave application is required." }, { status: 400 });
    }

    const { type, startDate, endDate, halfDay, reason, contact } = body;

    if (typeof startDate !== "string" || typeof endDate !== "string") {
      return NextResponse.json({ error: "Pick a start and end date." }, { status: 400 });
    }
    if (typeof reason !== "string") {
      return NextResponse.json({ error: "Add a short reason." }, { status: 400 });
    }

    const result = await applyForLeave({
      userId: gate.user.id,
      type: type as LeaveType,
      startDate,
      endDate,
      halfDay: (halfDay as HalfDaySlot) ?? HalfDaySlot.NONE,
      reason,
      contact: typeof contact === "string" ? contact : null,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code, ...result.meta },
        { status: result.status }
      );
    }

    return NextResponse.json(
      { request: result.request, balance: result.balance, message: result.message },
      { status: 201 }
    );
  } catch (err) {
    return serverError(err);
  }
}
