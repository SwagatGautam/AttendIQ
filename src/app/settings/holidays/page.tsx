import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import HolidaysClient from "@/components/HolidaysClient";

export const dynamic = "force-dynamic";

export default async function HolidaysSettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  // A holiday changes everyone's expected hours, so only admins may add one.
  if (session.user.role !== Role.ADMIN) redirect("/calendar");

  return <HolidaysClient />;
}
