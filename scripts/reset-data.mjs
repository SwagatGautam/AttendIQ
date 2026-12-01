#!/usr/bin/env node
/**
 * Clears the trial data so a workspace can go live with a clean slate.
 *
 *   node scripts/reset-data.mjs              # rehearsal — deletes, prints, rolls back
 *   node scripts/reset-data.mjs --confirm    # commits
 *
 *   ADMIN_PASSWORD=... node scripts/reset-data.mjs --users --admin=you@company.com
 *
 * --users also deletes every account and every invitation, then creates the one
 * --admin account in the same transaction. The office and holidays still stay.
 *
 * Kept: every User (so nobody has to re-register), the OfficeLocation geofence
 * and the Holiday calendar. Those last two read like "data" but are config:
 * without the geofence pin no check-in can be validated at all, and without the
 * holidays every festival day counts as expected hours and marks the whole
 * company absent. Wiping them would break the very first day of real use.
 *
 * Cleared: attendance, leave, regularizations, announcements, and invitations
 * that are already spent.
 *
 * The rehearsal is not a simulation — it runs the real deletes inside a
 * transaction and then rolls back, so the counts it prints and the foreign-key
 * order it proves are the same ones --confirm will use.
 */

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const CONFIRM = process.argv.includes("--confirm");
/** Pending invitations are live links for people who have not joined yet —
 *  forward-looking, not trial residue — so they survive unless asked for. */
const WIPE_USERS = process.argv.includes("--users");
const ALL_INVITATIONS = WIPE_USERS || process.argv.includes("--all-invitations");
const ADMIN_EMAIL = process.argv
  .find((a) => a.startsWith("--admin="))
  ?.slice("--admin=".length)
  .trim()
  .toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "";

/** Wiping every account without making an admin would let whoever registers
 *  first take over the workspace, so the two only happen together. */
if (WIPE_USERS && (!ADMIN_EMAIL || ADMIN_PASSWORD.length < 8)) {
  console.error("--users needs --admin=<email> and ADMIN_PASSWORD (8+ characters).");
  process.exit(1);
}

/** Accepted, revoked, or lapsed: nothing can be redeemed through these. */
const SPENT_INVITATIONS = {
  where: {
    OR: [
      { acceptedAt: { not: null } },
      { revokedAt: { not: null } },
      { expiresAt: { lt: new Date() } },
    ],
  },
};

/* ------------------------------------------------------------------ */
/* Which database is this?                                             */
/* ------------------------------------------------------------------ */

/** Host and database name only — never the password, which gets printed. */
function describeTarget(raw) {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return `${u.hostname}/${u.pathname.replace(/^\//, "") || "?"}`;
  } catch {
    return "unparseable DATABASE_URL";
  }
}

const target = describeTarget(process.env.DATABASE_URL);
if (!target) {
  console.error("DATABASE_URL is not set. Point it at the database you mean to clear.");
  process.exit(1);
}

/* ------------------------------------------------------------------ */
/* What gets cleared, in foreign-key order                             */
/* ------------------------------------------------------------------ */

/** Children before parents: a cascade would cover most of this, but doing it
 *  explicitly is what lets each step report its own count. Each step takes the
 *  client so the same list can run against a transaction or the base client. */
const STEPS = [
  ["AttendanceSession", (db) => db.attendanceSession.deleteMany()],
  ["Attendance", (db) => db.attendance.deleteMany()],
  ["LeaveDay", (db) => db.leaveDay.deleteMany()],
  ["LeaveRequest", (db) => db.leaveRequest.deleteMany()],
  ["Regularization", (db) => db.regularization.deleteMany()],
  ["Announcement", (db) => db.announcement.deleteMany()],
  [
    ALL_INVITATIONS ? "Invitation (all)" : "Invitation (spent)",
    (db) => db.invitation.deleteMany(ALL_INVITATIONS ? undefined : SPENT_INVITATIONS),
  ],
  ...(WIPE_USERS
    ? [
        ["VerificationToken", (db) => db.verificationToken.deleteMany()],
        ["User", (db) => db.user.deleteMany()],
      ]
    : []),
];

const PRESERVED = [
  ...(WIPE_USERS ? [] : [["User", (db) => db.user.count()]]),
  ["OfficeLocation", (db) => db.officeLocation.count()],
  ["Holiday", (db) => db.holiday.count()],
];

/* ------------------------------------------------------------------ */

const prisma = new PrismaClient();

console.log(`\nTarget   ${target}`);
console.log(`Mode     ${CONFIRM ? "COMMIT — this is permanent" : "rehearsal (rolls back)"}\n`);

/** Thrown to unwind the transaction once the rehearsal has its counts. */
class Rollback extends Error {
  constructor(rows) {
    super("rehearsal");
    this.rows = rows;
  }
}

try {
  let cleared;

  try {
    cleared = await prisma.$transaction(async (tx) => {
      const rows = [];
      for (const [label, run] of STEPS) {
        const { count } = await run(tx);
        rows.push([label, count]);
      }
      if (WIPE_USERS) {
        await tx.user.create({
          data: {
            email: ADMIN_EMAIL,
            name: "Swagat Gautam",
            password: await bcrypt.hash(ADMIN_PASSWORD, 12),
            role: "ADMIN",
          },
          select: { id: true },
        });
      }
      if (!CONFIRM) throw new Rollback(rows);
      return rows;
    }, { timeout: 60_000 });
  } catch (err) {
    if (!(err instanceof Rollback)) throw err;
    cleared = err.rows;
  }

  const width = Math.max(...cleared.map(([l]) => l.length), ...PRESERVED.map(([l]) => l.length));
  console.log(CONFIRM ? "Cleared" : "Would clear");
  for (const [label, count] of cleared) {
    console.log(`  ${label.padEnd(width)}  ${String(count).padStart(6)}`);
  }

  console.log("\nKept");
  for (const [label, count] of PRESERVED) {
    console.log(`  ${label.padEnd(width)}  ${String(await count(prisma)).padStart(6)}`);
  }

  if (WIPE_USERS) {
    console.log(`\nAdmin    ${ADMIN_EMAIL} ${CONFIRM ? "created" : "would be created"}`);
  }

  const total = cleared.reduce((sum, [, c]) => sum + c, 0);
  console.log(
    CONFIRM
      ? `\n✓ ${total} rows deleted. The workspace is clean.\n`
      : `\n${total} rows would be deleted. Nothing was written — re-run with --confirm.\n`,
  );
} catch (err) {
  console.error(`\nFailed: ${err.message}\n`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
