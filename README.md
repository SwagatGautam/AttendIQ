# AttendIQ

An HRMS built around **location-verified check-in**: multi-session
check-in/check-out with a grace period, **self-approving leave**, a company
holiday calendar, attendance corrections, a people directory and org-wide
analytics.

Built with Next.js 14 (App Router), Prisma, PostgreSQL, NextAuth and Tailwind.

```
npm install
cp .env.example .env      # set DATABASE_URL and NEXTAUTH_SECRET
npm run db:deploy
npm run seed -- --reset   # optional: a demo company with 45 days of history
npm run dev
```

Without the seed, the first account to register becomes the admin.

---

## How it works

### Location-verified check-in

An administrator stands at the office and captures the geofence from their own
browser (**Office → Use my current location**). That pin plus a radius becomes
the only place check-in is accepted.

Every check-in sends a fresh browser fix to the server, which recomputes the
haversine distance to the pin and **decides there**. The client's opinion is
never trusted — the in-range badge on the dashboard is a courtesy preview, and
tampering with it changes nothing.

A check-in is refused when:

| Condition | Response |
|---|---|
| No coordinates supplied | `400` — location is required |
| No geofence configured | `409` — admin must pin the office first |
| Outside the radius | `403` — reports the actual distance |
| GPS accuracy worse than the limit | `403` — a fuzzy fix cannot prove presence |

Check-outs record location too, but are **not** blocked by default — somebody
who has already left still needs to close their day. Off-site check-outs are
flagged on the record (`checkOutOffsite`) and shown in the UI and CSV. Set
`ENFORCE_GEOFENCE_ON_CHECKOUT=true` to block them instead.

> Browsers only expose geolocation over **HTTPS or `localhost`**. On a plain-HTTP
> deployment, check-in will fail with a clear message.

### Working hours and grace

Defaults: **09:30 → 17:30**, with a **15 minute grace period**.

- Arrive at or before **09:45** → `PRESENT`, and lateness is recorded but not
  held against you.
- Arrive at **09:46** or later → `LATE`, with the full lateness measured from
  09:30 (so 09:46 records 16 late minutes, not 1).
- Work under 4 hours → `HALF_DAY`.
- A working day with no record → `ABSENT` in the weekly report.
- Leaving before 17:30 records early-leave minutes; staying past it records
  overtime.

All of it is configurable — see [Configuration](#configuration).

### Multiple sessions per day

Check-in/check-out pairs are stored individually, so a lunch break does not
count as worked time. The day record aggregates them:

- `firstCheckIn` / `lastCheckOut` drive lateness and overtime
- `workedMinutes` is the sum of completed sessions only

Aggregates are recomputed from the raw sessions after every mutation, so they
can never drift.

### Timezone correctness

A "day" always means a day in the **office's** timezone (`APP_TIMEZONE`), not
the server's. Day boundaries and start/end comparisons are resolved in that
zone, so the app behaves identically on a laptop and on a UTC serverless host.
Checking in at 00:15 Kathmandu time is recorded against that calendar day, not
the previous one.

---

## Getting started

```bash
npm install
cp .env.example .env      # then fill in DATABASE_URL and NEXTAUTH_SECRET
npx prisma migrate dev --name attendance-revamp
npm run dev
```

Then:

1. Register an account — **the first account to register becomes the admin.**
2. Go to **Office** and, *while standing at the office*, press
   **Use my current location**, set a radius, and save.
3. Check in from the dashboard.

### Generating a session secret

```bash
openssl rand -base64 32
```

### Promoting someone to admin

The first registered account is an admin. To change any other account:

```bash
npm run set-role -- someone@company.com ADMIN
npm run set-role -- someone@company.com EMPLOYEE
```

You can also list emails in `ADMIN_EMAILS` to make them admins at registration.

---

## Configuration

Everything below is optional and shown with its default. See `.env.example`.

| Variable | Default | Purpose |
|---|---|---|
| `APP_TIMEZONE` | `Asia/Kathmandu` | IANA zone all days and hours resolve in |
| `WORK_START_TIME` | `09:30` | Scheduled start |
| `WORK_END_TIME` | `17:30` | Scheduled end |
| `GRACE_PERIOD_MINUTES` | `15` | Lateness tolerated before `LATE` |
| `HALF_DAY_THRESHOLD_MINUTES` | `240` | Below this, a day is `HALF_DAY` |
| `WORKING_DAYS` | `1,2,3,4,5` | 0 = Sunday … 6 = Saturday |
| `DEFAULT_OFFICE_RADIUS_METERS` | `150` | Radius for a new pin |
| `MAX_LOCATION_ACCURACY_METERS` | `150` | Reject fixes fuzzier than this |
| `ENFORCE_GEOFENCE_ON_CHECKOUT` | `false` | Block off-site check-outs |
| `ADMIN_EMAILS` | — | Comma-separated emails always made admin |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | — | Optional Google sign-in |

Changing `WORK_START_TIME`, `WORK_END_TIME` or `GRACE_PERIOD_MINUTES` affects
how **future** days are classified. Already-stored days keep the status they
were given at the time.

---

### Leave, and why nothing waits for approval

Leave is approved the instant it is submitted. There is no queue and no
approver, which means every rule a manager would normally apply has to be a
check that runs *before* the row is written. Three limits do that work:

| Limit | Default | Applies to |
|---|---|---|
| Yearly pool | 12 annual, 6 sick | each paid type separately |
| Monthly cap | 1.5 days | annual and sick, combined |
| Unpaid leave | no limit | the release valve once paid leave is spent |

The monthly cap is deliberately smaller than the yearly pools: it stops a
year's entitlement being spent in one block, and half-day support is what makes
a figure like 1.5 usable at all. Unpaid leave sits outside both — the lost pay
is its own deterrent, and capping it would only strand someone in a real
emergency. Every unpaid day is reported to admins separately.

**Weekends and company holidays inside a range are never charged.** A Friday →
Monday absence costs two days, not four. A range that lands entirely on a
weekend is refused rather than silently costing nothing.

Other rules worth knowing: a date can only be booked once (enforced by a unique
index, so two racing requests cannot both take it); a full day of leave is
refused on a day that already has attendance, though a half day is allowed —
that is exactly how someone records leaving at lunch; and withdrawing leave
frees the dates immediately, but only before it has started.

### Corrections

A strict geofence is right for the common case and wrong for the honest
exceptions — a dead phone, a denied permission, a client site, a day worked
from home. Corrections record those, auto-approved and open for 14 days.

They never become `AttendanceSession` rows. A session means *the server
verified these coordinates*; a correction means *this person asserts they
worked*. Keeping them apart is what leaves the geofenced record worth trusting.
Reports merge them at read time and label the difference, including in the CSV.

---

## Pages

| Route | Who | What |
|---|---|---|
| `/dashboard` | everyone | Live clock, check in/out, location, leave balance, who's out, notices |
| `/reports` | everyone | Own weekly report, week navigation, CSV export |
| `/leave` | everyone | Apply, balances, monthly usage, history |
| `/corrections` | everyone | File and withdraw attendance corrections |
| `/calendar` | everyone | Team leave calendar and company holidays |
| `/directory` | everyone | People, departments, birthdays and anniversaries |
| `/profile` | everyone | Own contact details |
| `/team` | admin | Every employee's week side by side |
| `/insights` | admin | Org-wide trends, punctuality spread, departments, outliers |
| `/settings` | admin | Office pin, holidays, notices, people |

## API

| Endpoint | Method | Notes |
|---|---|---|
| `/api/checkin` | POST | Body `{ latitude, longitude, accuracy }`. Geofenced. |
| `/api/checkout` | POST | Same body. Closes the open session. |
| `/api/dashboard` | GET | Everything the home screen renders, in one round trip |
| `/api/attendance/today` | GET | Today's record, active geofence, policy |
| `/api/leave` | GET / POST | Balance and history; POST files and approves |
| `/api/leave/[id]` | DELETE | Withdraws and returns the days |
| `/api/leave/calendar` | GET | `?month=YYYY-MM-DD` — who is off, plus holidays |
| `/api/regularization` | GET / POST | Corrections |
| `/api/holidays` | GET / POST | POST is admin only |
| `/api/directory` | GET | People, departments, celebrations |
| `/api/profile` | GET / PATCH | Self-service fields only |
| `/api/admin/users/[id]` | PATCH | HR fields, role, active. Admin only |
| `/api/announcements` | GET / POST | POST is admin only |
| `/api/insights` | GET | `?days=7\|30\|90`. Admin only |
| `/api/reports/weekly` | GET | `?week=YYYY-MM-DD`, `?userId=` (admin) |
| `/api/reports/weekly/export` | GET | Same params, returns CSV |
| `/api/reports/team` | GET | Admin only |
| `/api/office` | GET / POST | GET for all; POST is admin only |
| `/api/auth/register` | POST | First account becomes admin |

Weeks run **Monday → Sunday**. `?week=` accepts any date inside the week you
want.

An employee passing `?userId=` is silently ignored rather than rejected, so a
shared link can never leak a colleague's record.

---

## Data model

```
User ──< Attendance ──< AttendanceSession >── OfficeLocation
 │
 ├──< LeaveRequest ──< LeaveDay
 ├──< Regularization
 ├──< Announcement
 └──< User (manager → reports)

Holiday   (company-wide, one row per date)
```

- **`Attendance`** — one row per user per business day, holding the derived
  status and aggregates. Unique on `(userId, date)`.
- **`AttendanceSession`** — one row per check-in/check-out pair, with the
  coordinates, browser accuracy and server-computed distance for both ends.
- **`OfficeLocation`** — the geofence. Exactly one row is active; saving a new
  pin deactivates the previous one in the same transaction, so history is kept.
- **`LeaveRequest`** — one application. There is no `PENDING` state by design.
- **`LeaveDay`** — one row per calendar day actually charged, exploded from the
  range. This is what makes "is this person off on that date?" a single indexed
  lookup, and its `@@unique([userId, date])` is what stops double-booking at the
  database level rather than in application code.
- **`Regularization`** — an asserted day, kept apart from verified sessions.
- **`Holiday`** — one per date, company-wide.

`ABSENT`, `ON_LEAVE` and `HOLIDAY` are never stored. They are synthesised by the
reporting layer, in that priority order, for working days with no record — which
is what makes an absence visible in the weekly view *and* stops an approved day
off from being counted as one.

---

## Notes on deployment

- **Migrations are committed** (`prisma/migrations/`). Run `npm run db:deploy`
  on release; do not regenerate them per environment.
- Serve over HTTPS, or the browser will refuse to provide location.
- Set `NEXTAUTH_URL` to the deployed origin.
- `npm run seed -- --reset` **deletes every user, attendance record, leave
  request and holiday.** It refuses to run against a non-empty database without
  that flag. It is for local demos, not production.

## Limitations worth knowing

- Browser geolocation can be spoofed by a determined user with developer tools
  or a mock-location app. The geofence raises the bar and creates an audit
  trail — it is not tamper-proof. Hardware attestation, IP/Wi-Fi cross-checks or
  supervisor approval are the next step if you need stronger guarantees.
- Accuracy indoors is often ±20–50 m, so a radius under ~50 m will produce false
  refusals. 100–150 m is a practical floor for most offices.
- Auto-approved leave is a policy choice, not an oversight. It trades a manager's
  discretion for hard limits applied uniformly. If you need discretion back —
  blackout periods, minimum notice, team-coverage rules — those belong as
  additional checks in `applyForLeave`, which is the single place every
  application passes through.
- Corrections are self-service and auto-approved, so they are only as honest as
  the people filing them. They are attributed, timestamped, capped at 14 days,
  and flagged distinctly from verified punches everywhere they appear — enough
  for an admin to audit, not enough to prevent misuse on its own.
- Analytics fold the whole window in memory rather than aggregating in SQL. That
  is the right trade for a company that fits in one office; at a few hundred
  people, move `getOrgOverview` to grouped queries.
