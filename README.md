# AttendIQ — Employee Attendance System

A production-ready, full-stack attendance tracking system built with Next.js 14, Prisma, PostgreSQL, and NextAuth.

![Stack](https://img.shields.io/badge/Next.js-14-black) ![Prisma](https://img.shields.io/badge/Prisma-ORM-blue) ![Tailwind](https://img.shields.io/badge/TailwindCSS-3-teal)

---

## Features

- **Authentication** — Email/password + optional Google OAuth via NextAuth
- **Check-In / Check-Out** — One-click attendance with duplicate-guard rules
- **Live Work Timer** — Real-time elapsed time counter while working
- **Late Check-In Detection** — Flags check-ins after 9:30 AM
- **Weekly Summary** — Bar chart + table of hours per day
- **Stats** — Total weekly hours, daily average, days worked
- **Dark UI** — Polished dark-mode-first design with Tailwind + Google Fonts

---

## Project Structure

```
attendance-system/
├── prisma/
│   └── schema.prisma          # DB schema (User, Attendance, Sessions)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/
│   │   │   │   ├── [...nextauth]/route.ts   # NextAuth handler
│   │   │   │   └── register/route.ts        # User registration
│   │   │   ├── checkin/route.ts             # POST /api/checkin
│   │   │   ├── checkout/route.ts            # POST /api/checkout
│   │   │   └── attendance/
│   │   │       ├── today/route.ts           # GET /api/attendance/today
│   │   │       └── week/route.ts            # GET /api/attendance/week
│   │   ├── dashboard/page.tsx   # Protected dashboard page
│   │   ├── login/page.tsx       # Login/register page
│   │   ├── globals.css
│   │   └── layout.tsx
│   ├── components/
│   │   ├── DashboardClient.tsx  # Main dashboard (client)
│   │   ├── LiveTimer.tsx        # Real-time elapsed timer
│   │   ├── WeeklyChart.tsx      # Recharts bar chart
│   │   └── Providers.tsx        # SessionProvider wrapper
│   ├── lib/
│   │   ├── prisma.ts            # Singleton Prisma client
│   │   ├── auth.ts              # NextAuth options
│   │   └── attendance.ts        # Business logic helpers
│   └── types/
│       └── next-auth.d.ts       # Session type augmentation
├── .env.example
├── next.config.js
├── tailwind.config.js
├── tsconfig.json
└── vercel.json
```

---

## Local Setup

### 1. Clone & install

```bash
git clone <your-repo>
cd attendance-system
npm install
```

### 2. Configure environment

```bash
cp .env.example .env.local
# Edit .env.local with your values
```

Required variables:

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string |
| `NEXTAUTH_SECRET` | Random secret (`openssl rand -base64 32`) |
| `NEXTAUTH_URL` | App URL (`http://localhost:3000` locally) |
| `GOOGLE_CLIENT_ID` | Optional — for Google login |
| `GOOGLE_CLIENT_SECRET` | Optional — for Google login |

### 3. Initialize database

```bash
npx prisma migrate dev --name init
npx prisma generate
```

### 4. Run dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

---

## Vercel Deployment

### Step 1 — Database

Use any PostgreSQL provider. Recommended options:
- **[Neon](https://neon.tech)** — Free tier, serverless-native, works seamlessly with Vercel
- **[Supabase](https://supabase.com)** — Free tier, includes dashboard
- **[Railway](https://railway.app)** — Simple setup

Copy the connection string (use the **pooled** connection string for Neon).

### Step 2 — Deploy to Vercel

```bash
npm i -g vercel
vercel
```

Or connect your GitHub repo at [vercel.com/new](https://vercel.com/new).

### Step 3 — Set Environment Variables in Vercel

In Vercel Dashboard → Project → Settings → Environment Variables, add:

```
DATABASE_URL       = postgresql://...?sslmode=require
NEXTAUTH_SECRET    = <your-secret>
NEXTAUTH_URL       = https://your-app.vercel.app
```

### Step 4 — Run migrations on production

```bash
# After first deploy
npx prisma migrate deploy
```

Or add to your `package.json` build script:

```json
"build": "prisma migrate deploy && prisma generate && next build"
```

---

## API Reference

### `POST /api/auth/register`
Register a new user.
```json
{ "name": "Jane", "email": "jane@co.com", "password": "secret" }
```

### `POST /api/checkin`
Check in for today. Requires authenticated session.
- Returns `400` if already checked in today.

### `POST /api/checkout`
Check out for today. Requires authenticated session.
- Returns `400` if not checked in or already checked out.

### `GET /api/attendance/today`
Get today's attendance record and status.
```json
{
  "record": { "checkIn": "...", "checkOut": null, "duration": null },
  "status": "working",
  "isLate": false
}
```

### `GET /api/attendance/week?date=2024-01-15`
Get weekly summary. `date` is optional (defaults to current week).
```json
{
  "records": [...],
  "totalHours": 32.5,
  "averageDailyHours": 8.1,
  "weekStart": "...",
  "weekEnd": "..."
}
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14 (App Router) + React 18 |
| Styling | TailwindCSS 3 + custom CSS animations |
| Auth | NextAuth v4 (JWT sessions) |
| ORM | Prisma 5 |
| Database | PostgreSQL |
| Charts | Recharts |
| Dates | date-fns |
| Deployment | Vercel (serverless) |

---

## Business Rules

- A user **cannot check-in twice** on the same day (`UNIQUE [userId, date]` constraint)
- A user **must check-in** before they can check-out
- A user **cannot check-out twice** in the same day
- **Late check-in** is flagged if check-in time is after 9:30 AM
- `duration` is stored in **minutes** as an integer
- Weekly summary uses **Monday–Sunday** week boundaries

---

## License

MIT