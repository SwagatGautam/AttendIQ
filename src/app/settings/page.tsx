import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import SettingsHubClient from "@/components/SettingsHubClient";
import { policySummary } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== Role.ADMIN) redirect("/dashboard");

  return <SettingsHubClient policy={policySummary} />;
}
