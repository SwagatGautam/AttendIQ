import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import InsightsClient from "@/components/InsightsClient";

export const dynamic = "force-dynamic";

export default async function InsightsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  // Org-wide analytics expose every employee's figures.
  if (session.user.role !== Role.ADMIN) redirect("/dashboard");

  return <InsightsClient />;
}
