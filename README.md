# Board Prep Tracker

A calm, coach-style study tracker for one CBSE Class 12 (Humanities) student and her Guardian.
It tells her what to do today, records what she actually did, shows progress, and nudges gently
when something slips. It does not teach, explain or generate notes.

- **Student** (Galaxy Tab A9, Samsung Internet or Chrome): daily plan, chapter tracker, past-paper
  timer, answer-writing drills, check-ins. Works offline and installs as an app.
- **Guardian** (phone or laptop): read-only view of her progress, nudges, and tests to set and mark.

No ads, analytics, trackers or AI calls. Everything runs on the seed data in `data/` plus her own
entries.

## Run it locally

```bash
npm install
cp .env.example .env.local   # the defaults use a local SQLite file
npm run dev
```

Open http://localhost:3000.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Production build |
| `npm run lint` | ESLint |

## Environment variables

| Name | Where | Purpose |
|---|---|---|
| `TURSO_DATABASE_URL` | server | Turso (libSQL) database URL. `file:./.data/local.db` for local work. |
| `TURSO_AUTH_TOKEN` | server | Auth token for the hosted database. Empty for a local file. |
| `SETUP_CODE` | server | Code needed to claim the Student role on first run. |
| `CRON_SECRET` | server | Secret Vercel Cron sends when it calls the report and alert routes. |

Never commit real values. `.env*` files are git-ignored except `.env.example`.

## Project layout

```
app/         routes: student app under (student)/, Guardian under guardian/, API under api/
components/  UI pieces
data/        static seed data: subjects, chapters, papers, drill questions, quotes, CLAT links
lib/         pure logic: planner, priority, timers, dates, reports, alerts, sync
db/          SQL migrations
tests/       Vitest unit tests
public/      icons and web app manifest
```

## Status

Under active construction. This README is completed at hand-over.
