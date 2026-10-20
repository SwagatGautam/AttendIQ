import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import OfficeSettingsClient from "@/components/OfficeSettingsClient";

export const dynamic = "force-dynamic";

export default async function OfficeSettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  // Whoever can move the geofence can authorise check-ins anywhere.
  if (session.user.role !== Role.ADMIN) redirect("/dashboard");

  return <OfficeSettingsClient />;
}
