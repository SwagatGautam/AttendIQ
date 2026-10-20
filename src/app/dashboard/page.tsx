import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import DashboardClient from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <DashboardClient
      isAdmin={session.user.role === Role.ADMIN}
      displayName={session.user.name ?? session.user.email ?? "there"}
    />
  );
}
