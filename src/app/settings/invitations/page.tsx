import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import InvitationsClient from "@/components/InvitationsClient";

export const dynamic = "force-dynamic";

export default async function InvitationsSettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  // An invitation can grant administrator access, so only admins may send one.
  if (session.user.role !== Role.ADMIN) redirect("/dashboard");

  return <InvitationsClient />;
}
