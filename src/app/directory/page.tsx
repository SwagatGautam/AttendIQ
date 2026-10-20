import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import DirectoryClient from "@/components/DirectoryClient";

export const dynamic = "force-dynamic";

export default async function DirectoryPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return <DirectoryClient isAdmin={session.user.role === Role.ADMIN} />;
}
