#!/usr/bin/env node
/**
 * Fills the database with a plausible small company so every screen can be
 * judged with real data in it — an empty dashboard tells you nothing about
 * whether the dashboard works.
 *
 *   node scripts/seed-demo.mjs --reset
 *
 * Refuses to run against a database that already has people in it unless
 * --reset is passed, because this deletes everything it touches.
 */

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const RESET = process.argv.includes("--reset");
const PASSWORD = "attendiq123";
const TZ = process.env.APP_TIMEZONE || "Asia/Kathmandu";

const WORK_START = { hour: 9, minute: 30 };
const WORK_END = { hour: 17, minute: 30 };
const GRACE_MINUTES = 15;
const HALF_DAY_MINUTES = 240;
const WORKING_DAYS = [1, 2, 3, 4, 5];
const HISTORY_DAYS = 45;

/* ------------------------------------------------------------------ */
/* Date helpers — mirrors src/lib/time.ts                              */
/* ------------------------------------------------------------------ */

const pad = (n) => String(n).padStart(2, "0");
const MS_DAY = 86_400_000;

const dayDate = (key) => new Date(`${key}T00:00:00.000Z`);
const keyOf = (date) => date.toISOString().slice(0, 10);
const addDays = (key, days) => keyOf(new Date(dayDate(key).getTime() + days * MS_DAY));
const dow = (key) => dayDate(key).getUTCDay();
const isWorkingDay = (key) => WORKING_DAYS.includes(dow(key));

/**
 * The real instant of a wall-clock time on a business day, in TZ.
 * Built through Date.UTC so an out-of-range minute (09:30 + 75) rolls into the
 * next hour instead of producing an invalid date.
 */
function zoned(key, hour, minute) {
  const [y, m, d] = key.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hour, minute, 0));
  const local = new Date(guess.toLocaleString("en-US", { timeZone: TZ }));
  const utc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (local.getTime() - utc.getTime()));
}

/** Deterministic pseudo-random in [0,1) — reruns produce the same company. */
let seedState = 42;
function rand() {
  seedState = (seedState * 1664525 + 1013904223) % 4294967296;
  return seedState / 4294967296;
}
const pick = (list) => list[Math.floor(rand() * list.length)];
const between = (min, max) => min + Math.floor(rand() * (max - min + 1));

/* ------------------------------------------------------------------ */
/* The company                                                         */
/* ------------------------------------------------------------------ */

const OFFICE = { lat: 27.7172, lng: 85.324, radius: 150 };

const PEOPLE = [
  { name: "Swagat Gautam",  email: "admin@attendiq.local",   role: "ADMIN",    dept: "Leadership",  title: "Founder",             code: "EMP-001", joined: "2022-04-04", dob: "1997-09-02", punctual: 0.9 },
  { name: "Riya Sharma",    email: "riya@attendiq.local",    role: "EMPLOYEE", dept: "Engineering", title: "Senior Engineer",     code: "EMP-002", joined: "2023-01-16", dob: "1996-08-28", punctual: 0.95 },
  { name: "Bikash Thapa",   email: "bikash@attendiq.local",  role: "EMPLOYEE", dept: "Engineering", title: "Backend Engineer",    code: "EMP-003", joined: "2023-07-03", dob: "1998-11-12", punctual: 0.6 },
  { name: "Anjali Karki",   email: "anjali@attendiq.local",  role: "EMPLOYEE", dept: "Engineering", title: "Frontend Engineer",   code: "EMP-004", joined: "2024-02-19", dob: "1999-03-25", punctual: 0.8 },
  { name: "Prakash Rai",    email: "prakash@attendiq.local", role: "EMPLOYEE", dept: "Design",      title: "Product Designer",    code: "EMP-005", joined: "2024-06-10", dob: "1995-08-31", punctual: 0.75 },
  { name: "Sunita Magar",   email: "sunita@attendiq.local",  role: "ADMIN",    dept: "People",      title: "HR Manager",          code: "EMP-006", joined: "2022-09-05", dob: "1993-12-08", punctual: 0.98 },
  { name: "Nabin Shrestha", email: "nabin@attendiq.local",   role: "EMPLOYEE", dept: "Sales",       title: "Account Executive",   code: "EMP-007", joined: "2025-01-13", dob: "1994-05-19", punctual: 0.5 },
  { name: "Manisha Gurung", email: "manisha@attendiq.local", role: "EMPLOYEE", dept: "Sales",       title: "Sales Development",   code: "EMP-008", joined: "2025-08-18", dob: "2000-01-30", punctual: 0.85 },
];

const REPORTS_TO = {
  "riya@attendiq.local": "admin@attendiq.local",
  "bikash@attendiq.local": "riya@attendiq.local",
  "anjali@attendiq.local": "riya@attendiq.local",
  "prakash@attendiq.local": "admin@attendiq.local",
  "sunita@attendiq.local": "admin@attendiq.local",
  "nabin@attendiq.local": "admin@attendiq.local",
  "manisha@attendiq.local": "nabin@attendiq.local",
};

const HOLIDAYS = [
  // One in the recent past so the last-30-days reports have a holiday in them.
  { date: "2026-07-31", name: "Company Day" },
  { date: "2026-08-20", name: "Janai Purnima" },
  { date: "2026-09-17", name: "Constitution Day" },
  { date: "2026-10-19", name: "Ghatasthapana" },
  { date: "2026-10-26", name: "Vijaya Dashami" },
  { date: "2026-11-09", name: "Laxmi Puja" },
  { date: "2026-12-25", name: "Christmas Day", optional: true },
];

const NOTICES = [
  {
    title: "Dashain holidays confirmed",
    body: "The office is closed 19 and 26 October. Both are on the holiday calendar, so they will not be charged against anyone's leave and will not count as absences.",
    category: "EVENT",
    pinned: true,
  },
  {
    title: "Leave now approves itself",
    body: "Applications no longer wait on anyone. Submit from Time off and it is approved on the spot, as long as it fits the 1.5 days a month cap and your annual or sick balance. Unpaid leave stays available once those run out.",
    category: "POLICY",
    pinned: true,
  },
  {
    title: "Forgot to check in?",
    body: "Use Corrections. A missed punch, a day working from home, or an off-site client visit can be recorded for up to 14 days afterwards and counts immediately.",
    category: "GENERAL",
  },
];

const LEAVE_REASONS = {
  ANNUAL: ["Family function out of town", "Short trip to Pokhara", "Personal work", "Sister's wedding"],
  SICK: ["Fever and a bad throat", "Food poisoning", "Migraine", "Doctor's appointment"],
  UNPAID: ["Extended family emergency"],
};

const CORRECTION_REASONS = {
  MISSED_PUNCH: "Phone battery died before I could check out",
  WORK_FROM_HOME: "Worked from home, road to office was blocked",
  ON_DUTY: "Client meeting at their office all day",
};

/* ------------------------------------------------------------------ */

function deriveDay(key, sessions) {
  const firstCheckIn = sessions.reduce((a, s) => (s.checkInAt < a ? s.checkInAt : a), sessions[0].checkInAt);
  const lastCheckOut = sessions.reduce((a, s) => (s.checkOutAt > a ? s.checkOutAt : a), sessions[0].checkOutAt);
  const workedMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);

  const scheduledStart = zoned(key, WORK_START.hour, WORK_START.minute);
  const scheduledEnd = zoned(key, WORK_END.hour, WORK_END.minute);

  const lateMinutes = Math.max(0, Math.floor((firstCheckIn - scheduledStart) / 60_000));
  const withinGrace = lateMinutes <= GRACE_MINUTES;
  const delta = Math.floor((lastCheckOut - scheduledEnd) / 60_000);

  const status =
    workedMinutes < HALF_DAY_MINUTES ? "HALF_DAY" : !withinGrace ? "LATE" : "PRESENT";

  return {
    firstCheckIn,
    lastCheckOut,
    workedMinutes,
    lateMinutes,
    withinGrace,
    earlyLeaveMinutes: delta < 0 ? -delta : 0,
    overtimeMinutes: delta > 0 ? delta : 0,
    status,
  };
}

async function main() {
  const existing = await prisma.user.count();
  if (existing > 0 && !RESET) {
    console.error(
      `Refusing to seed: ${existing} user(s) already exist.\n` +
        `Re-run with --reset to delete everything and rebuild the demo company.`
    );
    process.exit(1);
  }

  if (RESET) {
    console.log("Clearing existing data…");
    await prisma.$executeRawUnsafe(
      `TRUNCATE "LeaveDay","LeaveRequest","Regularization","Announcement","Holiday",` +
        `"AttendanceSession","Attendance","OfficeLocation","Session","Account","User" ` +
        `RESTART IDENTITY CASCADE`
    );
  }

  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  /* --- People --------------------------------------------------- */

  const users = {};
  for (const person of PEOPLE) {
    users[person.email] = await prisma.user.create({
      data: {
        name: person.name,
        email: person.email,
        password: passwordHash,
        role: person.role,
        employeeCode: person.code,
        department: person.dept,
        designation: person.title,
        phone: `+977 98${between(10, 99)}${between(100000, 999999)}`,
        joinedAt: dayDate(person.joined),
        dateOfBirth: dayDate(person.dob),
      },
    });
  }

  for (const [email, managerEmail] of Object.entries(REPORTS_TO)) {
    await prisma.user.update({
      where: { id: users[email].id },
      data: { managerId: users[managerEmail].id },
    });
  }
  console.log(`Created ${PEOPLE.length} people.`);

  /* --- Office --------------------------------------------------- */

  await prisma.officeLocation.create({
    data: {
      name: "Kathmandu HQ",
      address: "Durbar Marg, Kathmandu",
      latitude: OFFICE.lat,
      longitude: OFFICE.lng,
      radiusMeters: OFFICE.radius,
      createdById: users["admin@attendiq.local"].id,
    },
  });
  console.log("Pinned the office geofence.");

  /* --- Holidays ------------------------------------------------- */

  for (const holiday of HOLIDAYS) {
    await prisma.holiday.create({
      data: {
        date: dayDate(holiday.date),
        name: holiday.name,
        optional: holiday.optional ?? false,
        createdById: users["sunita@attendiq.local"].id,
      },
    });
  }
  const holidayKeys = new Set(HOLIDAYS.map((h) => h.date));
  console.log(`Added ${HOLIDAYS.length} company holidays.`);

  /* --- Leave ---------------------------------------------------- */
  // At most one day per person per month, so nothing breaches the 1.5 cap.

  const leaveDays = new Set(); // "email|date", also used to skip attendance
  const bookedDates = new Set(); // "email|date" for every leave day, half included
  let leaveCount = 0;

  const bookLeave = async (person, key, type, half) => {
    if (!isWorkingDay(key) || holidayKeys.has(key)) return false;
    if (bookedDates.has(`${person.email}|${key}`)) return false;

    const request = await prisma.leaveRequest.create({
      data: {
        userId: users[person.email].id,
        type,
        startDate: dayDate(key),
        endDate: dayDate(key),
        halfDay: half ? (rand() < 0.5 ? "FIRST_HALF" : "SECOND_HALF") : "NONE",
        days: half ? 0.5 : 1,
        reason: pick(LEAVE_REASONS[type]),
        appliedAt: new Date(dayDate(key).getTime() - 5 * MS_DAY),
      },
    });

    await prisma.leaveDay.create({
      data: {
        leaveRequestId: request.id,
        userId: users[person.email].id,
        date: dayDate(key),
        portion: half ? 0.5 : 1,
      },
    });

    bookedDates.add(`${person.email}|${key}`);
    // A half day still leaves half a working day, so only a full day blocks
    // attendance from being generated for that date.
    if (!half) leaveDays.add(`${person.email}|${key}`);
    leaveCount += 1;
    return true;
  };

  // Recent past, so the last-30-days reports actually contain approved leave.
  for (const person of PEOPLE.slice(1, 5)) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const key = addDays(today, -between(3, 25));
      const type = rand() < 0.5 ? "ANNUAL" : "SICK";
      if (await bookLeave(person, key, type, rand() < 0.3)) break;
    }
  }

  // And upcoming, so the calendar and "out today" have something ahead of them.
  for (const person of PEOPLE) {
    for (const monthOffset of [0, 1, 2]) {
      if (rand() > 0.5) continue;
      const base = new Date(dayDate(today));
      base.setUTCMonth(base.getUTCMonth() + monthOffset, between(2, 26));
      const key = keyOf(base);
      if (key <= today) continue;
      await bookLeave(person, key, rand() < 0.6 ? "ANNUAL" : "SICK", rand() < 0.25);
    }
  }
  console.log(`Booked ${leaveCount} leave requests.`);

  /* --- Attendance history --------------------------------------- */

  let dayCount = 0;
  let sessionCount = 0;
  // Days nobody punched. Some become corrections below; the rest stay as the
  // genuine unaccounted absences the reports are supposed to surface.
  const missedDays = [];

  for (const person of PEOPLE) {
    for (let i = HISTORY_DAYS; i >= 0; i--) {
      const key = addDays(today, -i);
      if (!isWorkingDay(key) || holidayKeys.has(key)) continue;
      if (leaveDays.has(`${person.email}|${key}`)) continue;
      if (key > today) continue;
      // Nobody had joined before their start date.
      if (key < person.joined) continue;

      // A few genuinely unaccounted days, so the reports have something to say.
      if (rand() < 0.08) {
        missedDays.push({ email: person.email, key });
        continue;
      }

      const late = rand() > person.punctual;
      const inMinute = late ? between(20, 75) : between(-25, 12);
      const startHour = WORK_START.hour;
      const startMin = WORK_START.minute + inMinute;

      const checkIn = zoned(key, startHour, startMin);

      // A short day now and then, and a long one now and then.
      const shift = rand() < 0.08 ? between(180, 260) : between(455, 585);
      const checkOut = new Date(checkIn.getTime() + shift * 60_000);

      // Half the time the day is split by a lunch break.
      const split = rand() < 0.45 && shift > 300;
      const sessions = [];

      if (split) {
        const firstLeg = Math.floor(shift * (0.4 + rand() * 0.2));
        const breakLen = between(30, 60);
        const firstOut = new Date(checkIn.getTime() + firstLeg * 60_000);
        const secondIn = new Date(firstOut.getTime() + breakLen * 60_000);
        const secondLen = shift - firstLeg - breakLen;
        if (secondLen > 20) {
          sessions.push({ checkInAt: checkIn, checkOutAt: firstOut, durationMinutes: firstLeg });
          sessions.push({
            checkInAt: secondIn,
            checkOutAt: new Date(secondIn.getTime() + secondLen * 60_000),
            durationMinutes: secondLen,
          });
        }
      }
      if (sessions.length === 0) {
        sessions.push({ checkInAt: checkIn, checkOutAt: checkOut, durationMinutes: shift });
      }

      const agg = deriveDay(key, sessions);

      const attendance = await prisma.attendance.create({
        data: {
          userId: users[person.email].id,
          date: dayDate(key),
          status: agg.status,
          firstCheckIn: agg.firstCheckIn,
          lastCheckOut: agg.lastCheckOut,
          workedMinutes: agg.workedMinutes,
          lateMinutes: agg.lateMinutes,
          withinGrace: agg.withinGrace,
          earlyLeaveMinutes: agg.earlyLeaveMinutes,
          overtimeMinutes: agg.overtimeMinutes,
        },
      });

      for (const session of sessions) {
        const jitter = () => (rand() - 0.5) * 0.0009; // a few tens of metres
        await prisma.attendanceSession.create({
          data: {
            attendanceId: attendance.id,
            userId: users[person.email].id,
            checkInAt: session.checkInAt,
            checkOutAt: session.checkOutAt,
            durationMinutes: session.durationMinutes,
            checkInLat: OFFICE.lat + jitter(),
            checkInLng: OFFICE.lng + jitter(),
            checkInAccuracy: between(8, 35),
            checkInDistance: between(5, 90),
            checkOutLat: OFFICE.lat + jitter(),
            checkOutLng: OFFICE.lng + jitter(),
            checkOutAccuracy: between(8, 35),
            checkOutDistance: between(5, 140),
            checkOutOffsite: rand() < 0.06,
          },
        });
        sessionCount += 1;
      }
      dayCount += 1;
    }
  }
  console.log(`Generated ${dayCount} attendance days across ${sessionCount} sessions.`);

  /* --- Corrections ---------------------------------------------- */

  // Only days inside the 14-day correction window are eligible, which is the
  // same rule the app enforces.
  const windowStart = addDays(today, -14);
  const eligible = missedDays.filter((d) => d.key >= windowStart);
  let corrections = 0;

  for (const missed of eligible) {
    if (corrections >= 6) break;

    const type = pick(["MISSED_PUNCH", "WORK_FROM_HOME", "ON_DUTY"]);
    try {
      await prisma.regularization.create({
        data: {
          userId: users[missed.email].id,
          date: dayDate(missed.key),
          type,
          requestedIn: zoned(missed.key, 9, between(15, 45)),
          requestedOut: zoned(missed.key, 17, between(20, 55)),
          reason: CORRECTION_REASONS[type],
        },
      });
      corrections += 1;
    } catch {
      // One correction per person per day; skip a duplicate.
    }
  }
  console.log(
    `Filed ${corrections} attendance corrections, leaving ${missedDays.length - corrections} unaccounted days.`
  );

  /* --- Notices --------------------------------------------------- */

  for (const notice of NOTICES) {
    await prisma.announcement.create({
      data: { ...notice, authorId: users["sunita@attendiq.local"].id },
    });
  }
  console.log(`Posted ${NOTICES.length} notices.`);

  console.log("\nDone. Sign in with any of these — the password is the same for all:\n");
  for (const person of PEOPLE) {
    console.log(
      `  ${person.email.padEnd(28)} ${PASSWORD}   ${person.role === "ADMIN" ? "(admin)" : ""}`
    );
  }
  console.log("\nStart with admin@attendiq.local to see the admin-only screens.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
