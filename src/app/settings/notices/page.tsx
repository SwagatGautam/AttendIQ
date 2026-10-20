import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import NoticesClient from "@/components/NoticesClient";

export const dynamic = "force-dynamic";

export default async function NoticesSettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== Role.ADMIN) redirect("/dashboard");

  return <NoticesClient />;
}
