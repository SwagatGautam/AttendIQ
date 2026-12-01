/**
 * Single source of truth for the attendance policy.
 *
 * Every value can be overridden with an environment variable so the rules can
 * be tuned per deployment without touching code. Defaults match the policy the
 * system was specified with: 09:30 start, 15 minute grace, 17:30 end.
 */

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value === "true" || value === "1";
}

/** Parses "HH:mm" into { hour, minute }. Falls back on malformed input. */
function clock(
  value: string | undefined,
  fallbackHour: number,
  fallbackMinute: number
): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value ?? "");
  if (!match) return { hour: fallbackHour, minute: fallbackMinute };

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return { hour: fallbackHour, minute: fallbackMinute };
  }
  return { hour, minute };
}

/**
 * IANA timezone the business runs on. Every day boundary and every comparison
 * against start/end time is resolved in this zone, so the app behaves the same
 * whether it runs locally or on a UTC serverless host.
 */
export const TIMEZONE = process.env.APP_TIMEZONE || "Asia/Kathmandu";

export const WORK_START = clock(process.env.WORK_START_TIME, 9, 30);
export const WORK_END = clock(process.env.WORK_END_TIME, 17, 30);

/** Minutes after WORK_START during which a check-in still counts as on time. */
export const GRACE_MINUTES = num(process.env.GRACE_PERIOD_MINUTES, 15);

/** Minutes below which a present day is downgraded to HALF_DAY. */
export const HALF_DAY_MINUTES = num(process.env.HALF_DAY_THRESHOLD_MINUTES, 240);

/** Days counted as working days. 0 = Sunday … 6 = Saturday. */
export const WORKING_DAYS: number[] = (process.env.WORKING_DAYS || "1,2,3,4,5")
  .split(",")
  .map((d) => Number(d.trim()))
  .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);

/**
 * First day attendance counts, as "YYYY-MM-DD". Earlier days are treated as
 * non-working so nobody is marked absent for them. Empty means no cut-off.
 */
export const TRACKING_START_DATE = (process.env.TRACKING_START_DATE || "").trim();

/**
 * Reject a check-in whose browser-reported accuracy is worse than this many
 * metres. A wildly imprecise fix cannot prove presence, so it is not trusted.
 */
export const MAX_ACCURACY_METERS = num(process.env.MAX_LOCATION_ACCURACY_METERS, 150);

/**
 * Geofence check-outs as strictly as check-ins. Off by default: someone who
 * has already left should still be able to close their session rather than
 * leave it dangling forever. Off-site check-outs are flagged, not blocked.
 */
export const ENFORCE_GEOFENCE_ON_CHECKOUT = bool(
  process.env.ENFORCE_GEOFENCE_ON_CHECKOUT,
  false
);

/** Default radius applied to a newly captured office pin, in metres. */
export const DEFAULT_OFFICE_RADIUS_METERS = num(
  process.env.DEFAULT_OFFICE_RADIUS_METERS,
  150
);

/** Full scheduled day, in minutes (09:30 → 17:30 = 480 by default). */
export const EXPECTED_WORK_MINUTES =
  WORK_END.hour * 60 + WORK_END.minute - (WORK_START.hour * 60 + WORK_START.minute);

const pad = (n: number) => String(n).padStart(2, "0");

export const WORK_START_LABEL = `${pad(WORK_START.hour)}:${pad(WORK_START.minute)}`;
export const WORK_END_LABEL = `${pad(WORK_END.hour)}:${pad(WORK_END.minute)}`;

/** The latest an arrival can be without being marked late, as "HH:mm". */
export const GRACE_CUTOFF_LABEL = (() => {
  const total = WORK_START.hour * 60 + WORK_START.minute + GRACE_MINUTES;
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
})();

/* ------------------------------------------------------------------ */
/* Leave policy                                                        */
/* ------------------------------------------------------------------ */

/**
 * Paid leave granted per leave year, by type. Spending these is the only thing
 * that can exhaust an employee's paid entitlement.
 */
export const ANNUAL_LEAVE_QUOTA = num(process.env.ANNUAL_LEAVE_QUOTA, 12);
export const SICK_LEAVE_QUOTA = num(process.env.SICK_LEAVE_QUOTA, 6);

/**
 * The most paid leave that may be taken within a single calendar month,
 * counting annual and sick together. Deliberately smaller than the yearly
 * pools: it stops a year's entitlement being burned in one block, and the
 * half-day granularity is what makes a value like 1.5 usable at all.
 *
 * Unpaid leave is exempt — see LEAVE_UNPAID_EXEMPT below.
 */
export const MONTHLY_LEAVE_CAP = num(process.env.MONTHLY_LEAVE_CAP, 1.5);

/**
 * Unpaid leave sits outside both the monthly cap and the yearly pools. It is
 * the release valve for a genuine emergency once paid leave is spent, and the
 * lost pay is its own deterrent — a cap on top would only strand people. Every
 * unpaid day is surfaced to admins rather than being quietly absorbed.
 */
export const LEAVE_UNPAID_EXEMPT = bool(process.env.LEAVE_UNPAID_EXEMPT, true);

/** Month the leave year starts on, 1 = January. Quotas reset on its 1st. */
export const LEAVE_YEAR_START_MONTH = Math.min(
  12,
  Math.max(1, num(process.env.LEAVE_YEAR_START_MONTH, 1))
);

/**
 * How far either side of today an application may reach. Backdating exists for
 * the real case of falling ill and filing once you are back; it is bounded so
 * the historical record cannot be rewritten indefinitely.
 */
export const LEAVE_MAX_BACKDATE_DAYS = num(process.env.LEAVE_MAX_BACKDATE_DAYS, 30);
export const LEAVE_MAX_ADVANCE_DAYS = num(process.env.LEAVE_MAX_ADVANCE_DAYS, 365);

/** How far back a missed-punch or WFH day may be regularized. */
export const REGULARIZATION_MAX_BACKDATE_DAYS = num(
  process.env.REGULARIZATION_MAX_BACKDATE_DAYS,
  14
);

/* ------------------------------------------------------------------ */
/* Invitations                                                         */
/* ------------------------------------------------------------------ */

/**
 * How long an invitation link stays redeemable. Short enough that a forwarded
 * or leaked link stops working reasonably soon; long enough to survive someone
 * being on leave the week it was sent.
 */
export const INVITATION_EXPIRY_DAYS = Math.max(
  1,
  num(process.env.INVITATION_EXPIRY_DAYS, 7)
);

/**
 * Absolute base for links that travel outside the app — an invitation email
 * cannot use a relative URL.
 *
 * NEXTAUTH_URL is the deliberate first choice: it is the domain sign-in already
 * runs on, so a link built from it can never land on a host where the session
 * cookie will not apply. VERCEL_URL is the per-deployment fallback, and differs
 * on every deploy, which is why it is not preferred.
 */
export function appUrl(): string {
  const explicit = process.env.NEXTAUTH_URL || process.env.APP_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

export const leavePolicySummary = {
  annualQuota: ANNUAL_LEAVE_QUOTA,
  sickQuota: SICK_LEAVE_QUOTA,
  monthlyCap: MONTHLY_LEAVE_CAP,
  unpaidExempt: LEAVE_UNPAID_EXEMPT,
  yearStartMonth: LEAVE_YEAR_START_MONTH,
  maxBackdateDays: LEAVE_MAX_BACKDATE_DAYS,
  maxAdvanceDays: LEAVE_MAX_ADVANCE_DAYS,
  regularizationBackdateDays: REGULARIZATION_MAX_BACKDATE_DAYS,
};

/** Policy summary safe to expose to the browser. */
export const policySummary = {
  timezone: TIMEZONE,
  workStart: WORK_START_LABEL,
  workEnd: WORK_END_LABEL,
  graceMinutes: GRACE_MINUTES,
  graceCutoff: GRACE_CUTOFF_LABEL,
  expectedWorkMinutes: EXPECTED_WORK_MINUTES,
  halfDayMinutes: HALF_DAY_MINUTES,
  workingDays: WORKING_DAYS,
  maxAccuracyMeters: MAX_ACCURACY_METERS,
  leave: leavePolicySummary,
};
