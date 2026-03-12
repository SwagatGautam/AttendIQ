import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getTodayAttendance, isLateCheckIn } from "@/lib/attendance";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const record = await getTodayAttendance(session.user.id);

    if (!record) {
      return NextResponse.json({ record: null, status: "not_checked_in" });
    }

    const status = record.checkOut
      ? "completed"
      : "working";

    return NextResponse.json({
      record,
      status,
      isLate: record.checkIn ? isLateCheckIn(new Date(record.checkIn)) : false,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
