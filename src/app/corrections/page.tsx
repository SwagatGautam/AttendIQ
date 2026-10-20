import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import CorrectionsClient from "@/components/CorrectionsClient";
import { TIMEZONE } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function CorrectionsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <CorrectionsClient isAdmin={session.user.role === Role.ADMIN} timezone={TIMEZONE} />
  );
}
