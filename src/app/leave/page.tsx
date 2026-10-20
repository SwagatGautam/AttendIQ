import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import LeaveClient from "@/components/LeaveClient";

export const dynamic = "force-dynamic";

export default async function LeavePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return <LeaveClient isAdmin={session.user.role === Role.ADMIN} />;
}
