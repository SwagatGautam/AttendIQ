import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import WeeklyReportClient from "@/components/WeeklyReportClient";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return <WeeklyReportClient isAdmin={session.user.role === Role.ADMIN} />;
}
