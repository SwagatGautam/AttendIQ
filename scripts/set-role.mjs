#!/usr/bin/env node
/**
 * Promote or demote a user.
 *
 *   node scripts/set-role.mjs someone@company.com ADMIN
 *   node scripts/set-role.mjs someone@company.com EMPLOYEE
 *
 * Needed when the account that should administer the workspace was not the
 * first to register — only an ADMIN can pin the office geofence.
 */
import { PrismaClient } from "@prisma/client";

const [, , rawEmail, rawRole = "ADMIN"] = process.argv;
const role = rawRole.toUpperCase();

if (!rawEmail) {
  console.error("Usage: node scripts/set-role.mjs <email> [ADMIN|EMPLOYEE]");
  process.exit(1);
}

if (role !== "ADMIN" && role !== "EMPLOYEE") {
  console.error(`Unknown role "${rawRole}". Use ADMIN or EMPLOYEE.`);
  process.exit(1);
}

const prisma = new PrismaClient();

try {
  const user = await prisma.user.update({
    where: { email: rawEmail.trim().toLowerCase() },
    data: { role },
    select: { email: true, name: true, role: true },
  });
  console.log(`✓ ${user.name ?? user.email} is now ${user.role}`);
} catch (err) {
  if (err.code === "P2025") {
    console.error(`No user found with email ${rawEmail}`);
  } else {
    console.error(err.message);
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
