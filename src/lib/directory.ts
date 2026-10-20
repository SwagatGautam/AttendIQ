/**
 * The people directory and profile editing.
 *
 * Two levels of authority, deliberately separated: an employee owns how they
 * are reached (name, phone, birthday), and HR owns what they are (employee
 * code, department, designation, manager, joining date, role). Letting someone
 * edit their own designation would make the org chart fiction.
 */

import { Role } from "@prisma/client";
import { prisma } from "./prisma";
import { dateKeyToDayDate, dayDateToKey, toDateKey, daysBetweenKeys, addDaysToKey } from "./time";

export interface DirectoryPerson {
  id: string;
  name: string | null;
  email: string;
  role: Role;
  active: boolean;
  employeeCode: string | null;
  department: string | null;
  designation: string | null;
  phone: string | null;
  joinedAt: string | null;
  dateOfBirth: string | null;
  managerId: string | null;
  managerName: string | null;
  /** Whole years since joining, null when the joining date is unknown. */
  tenureYears: number | null;
  reportCount: number;
}

type UserRow = {
  id: string;
  name: string | null;
  email: string;
  role: Role;
  active: boolean;
  employeeCode: string | null;
  department: string | null;
  designation: string | null;
  phone: string | null;
  joinedAt: Date | null;
  dateOfBirth: Date | null;
  managerId: string | null;
  manager: { name: string | null; email: string } | null;
  _count?: { reports: number };
};

function tenure(joinedAt: Date | null): number | null {
  if (!joinedAt) return null;
  const days = daysBetweenKeys(dayDateToKey(joinedAt), toDateKey());
  return days < 0 ? 0 : Math.floor(days / 365.25);
}

function toPerson(u: UserRow): DirectoryPerson {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    employeeCode: u.employeeCode,
    department: u.department,
    designation: u.designation,
    phone: u.phone,
    joinedAt: u.joinedAt ? dayDateToKey(u.joinedAt) : null,
    dateOfBirth: u.dateOfBirth ? dayDateToKey(u.dateOfBirth) : null,
    managerId: u.managerId,
    managerName: u.manager?.name ?? u.manager?.email ?? null,
    tenureYears: tenure(u.joinedAt),
    reportCount: u._count?.reports ?? 0,
  };
}

const personSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  active: true,
  employeeCode: true,
  department: true,
  designation: true,
  phone: true,
  joinedAt: true,
  dateOfBirth: true,
  managerId: true,
  manager: { select: { name: true, email: true } },
  _count: { select: { reports: true } },
} as const;

export async function getDirectory(options: { includeInactive?: boolean } = {}): Promise<{
  people: DirectoryPerson[];
  departments: { name: string; count: number }[];
}> {
  const rows = await prisma.user.findMany({
    where: options.includeInactive ? {} : { active: true },
    select: personSelect,
    orderBy: [{ active: "desc" }, { name: "asc" }, { email: "asc" }],
  });

  const people = rows.map(toPerson);

  const counts = new Map<string, number>();
  for (const p of people) {
    if (!p.active) continue;
    const key = p.department?.trim() || "Unassigned";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const departments = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return { people, departments };
}

export async function getPerson(userId: string): Promise<DirectoryPerson | null> {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: personSelect });
  return row ? toPerson(row) : null;
}

/* ------------------------------------------------------------------ */
/* Editing                                                             */
/* ------------------------------------------------------------------ */

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined; // field omitted — leave as is
  if (value === null || value === "") return null; // explicitly cleared
  return DATE_KEY.test(value) ? dateKeyToDayDate(value) : undefined;
}

const clean = (value: string | null | undefined): string | null | undefined => {
  if (value === undefined) return undefined;
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
};

/** Fields an employee may change about themselves. */
export async function updateOwnProfile(
  userId: string,
  input: { name?: string; phone?: string | null; dateOfBirth?: string | null }
): Promise<{ ok: true; person: DirectoryPerson } | { ok: false; status: number; error: string }> {
  const name = clean(input.name);
  if (input.name !== undefined && !name) {
    return { ok: false, status: 400, error: "Your name cannot be empty." };
  }

  const dateOfBirth = parseDate(input.dateOfBirth);
  if (input.dateOfBirth !== undefined && dateOfBirth === undefined) {
    return { ok: false, status: 400, error: "Enter your date of birth as YYYY-MM-DD." };
  }

  const row = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(input.phone !== undefined ? { phone: clean(input.phone) } : {}),
      ...(dateOfBirth !== undefined ? { dateOfBirth } : {}),
    },
    select: personSelect,
  });

  return { ok: true, person: toPerson(row) };
}

/** Fields only an admin may change. */
export async function adminUpdatePerson(
  userId: string,
  actorId: string,
  input: {
    employeeCode?: string | null;
    department?: string | null;
    designation?: string | null;
    managerId?: string | null;
    joinedAt?: string | null;
    role?: Role;
    active?: boolean;
  }
): Promise<{ ok: true; person: DirectoryPerson } | { ok: false; status: number; error: string }> {
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, active: true },
  });
  if (!target) return { ok: false, status: 404, error: "That person no longer exists." };

  // Guard rails against locking everyone out of administration.
  if (userId === actorId && input.role && input.role !== Role.ADMIN) {
    return { ok: false, status: 409, error: "You cannot remove your own admin access." };
  }
  if (userId === actorId && input.active === false) {
    return { ok: false, status: 409, error: "You cannot deactivate your own account." };
  }
  if ((input.role && input.role !== Role.ADMIN) || input.active === false) {
    if (target.role === Role.ADMIN) {
      const admins = await prisma.user.count({ where: { role: Role.ADMIN, active: true } });
      if (admins <= 1) {
        return {
          ok: false,
          status: 409,
          error: "That is the last active admin. Promote someone else first.",
        };
      }
    }
  }

  if (input.managerId) {
    if (input.managerId === userId) {
      return { ok: false, status: 400, error: "Someone cannot report to themselves." };
    }
    // Walk up the chain so a cycle can never be created.
    let cursor: string | null = input.managerId;
    const seen = new Set<string>([userId]);
    while (cursor) {
      if (seen.has(cursor)) {
        return {
          ok: false,
          status: 400,
          error: "That reporting line loops back on itself.",
        };
      }
      seen.add(cursor);
      const next: { managerId: string | null } | null = await prisma.user.findUnique({
        where: { id: cursor },
        select: { managerId: true },
      });
      cursor = next?.managerId ?? null;
    }
  }

  const joinedAt = parseDate(input.joinedAt);
  if (input.joinedAt !== undefined && joinedAt === undefined) {
    return { ok: false, status: 400, error: "Enter the joining date as YYYY-MM-DD." };
  }

  try {
    const row = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.employeeCode !== undefined ? { employeeCode: clean(input.employeeCode) } : {}),
        ...(input.department !== undefined ? { department: clean(input.department) } : {}),
        ...(input.designation !== undefined ? { designation: clean(input.designation) } : {}),
        ...(input.managerId !== undefined ? { managerId: input.managerId || null } : {}),
        ...(joinedAt !== undefined ? { joinedAt } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
      },
      select: personSelect,
    });
    return { ok: true, person: toPerson(row) };
  } catch {
    return {
      ok: false,
      status: 409,
      error: "That employee code is already taken by someone else.",
    };
  }
}

/* ------------------------------------------------------------------ */
/* Celebrations                                                        */
/* ------------------------------------------------------------------ */

export interface Celebration {
  userId: string;
  name: string | null;
  email: string;
  department: string | null;
  kind: "birthday" | "anniversary";
  /** The date it lands on this year, as a calendar key. */
  date: string;
  daysAway: number;
  /** Years being marked; only meaningful for an anniversary. */
  years: number | null;
}

/** Moves a month/day to the next occurrence on or after today. */
function nextOccurrence(source: Date, today: string): string {
  const month = source.getUTCMonth();
  const day = source.getUTCDate();
  const thisYear = Number(today.slice(0, 4));

  for (const year of [thisYear, thisYear + 1]) {
    // Feb 29 in a common year rolls to Mar 1, which is the usual convention.
    const candidate = dayDateToKey(new Date(Date.UTC(year, month, day)));
    if (candidate >= today) return candidate;
  }
  return dayDateToKey(new Date(Date.UTC(thisYear + 1, month, day)));
}

/**
 * Birthdays and work anniversaries in the next `withinDays`. Small companies
 * only — this reads every active profile rather than doing date maths in SQL,
 * which keeps it portable and is trivially fast at this scale.
 */
export async function getUpcomingCelebrations(withinDays = 30): Promise<Celebration[]> {
  const today = toDateKey();
  const horizon = addDaysToKey(today, withinDays);

  const rows = await prisma.user.findMany({
    where: {
      active: true,
      OR: [{ dateOfBirth: { not: null } }, { joinedAt: { not: null } }],
    },
    select: {
      id: true,
      name: true,
      email: true,
      department: true,
      dateOfBirth: true,
      joinedAt: true,
    },
  });

  const out: Celebration[] = [];

  for (const row of rows) {
    if (row.dateOfBirth) {
      const date = nextOccurrence(row.dateOfBirth, today);
      if (date <= horizon) {
        out.push({
          userId: row.id,
          name: row.name,
          email: row.email,
          department: row.department,
          kind: "birthday",
          date,
          daysAway: daysBetweenKeys(today, date),
          years: null,
        });
      }
    }

    if (row.joinedAt) {
      const date = nextOccurrence(row.joinedAt, today);
      const years = Number(date.slice(0, 4)) - row.joinedAt.getUTCFullYear();
      // A joining date in the future, or the day itself, is not an anniversary.
      if (date <= horizon && years >= 1) {
        out.push({
          userId: row.id,
          name: row.name,
          email: row.email,
          department: row.department,
          kind: "anniversary",
          date,
          daysAway: daysBetweenKeys(today, date),
          years,
        });
      }
    }
  }

  return out.sort((a, b) => a.daysAway - b.daysAway || (a.name ?? "").localeCompare(b.name ?? ""));
}
