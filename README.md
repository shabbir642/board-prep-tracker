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
npm run dev:local
```

Open http://localhost:3000. `dev:local` uses a SQLite file in `.data/` and the throwaway setup code
`local-setup-code`, so nothing needs configuring. To try a second device (for example the Guardian),
open http://127.0.0.1:3000 in the same browser: it has its own cookies and storage.

`npm run dev` instead reads `.env.local` (copy `.env.example`), which is how you point a local run
at a hosted database.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev:local` | Development server with a local SQLite database, no setup |
| `npm run dev` | Development server using `.env.local` |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Builds the app and plays the whole test flow in a real browser with two devices (Playwright). First time: `npx playwright install chromium` |
| `npm run build` | Production build |
| `npm run lint` | ESLint |

## Environment variables

| Name | Where | Purpose |
|---|---|---|
| `TURSO_DATABASE_URL` | server | Turso (libSQL) database URL. `file:./.data/local.db` for local work. |
| `TURSO_AUTH_TOKEN` | server | Auth token for the hosted database. Empty for a local file. |
| `SETUP_CODE` | server | Required, at least 8 characters. Needed to claim the Student role on first run, and the way back in if every linked device is lost. Pick something long and keep it private. |
| `CRON_SECRET` | server | Secret Vercel Cron sends when it calls the report and alert routes. |

Never commit real values. `.env*` files are git-ignored except `.env.example`.

Without `TURSO_DATABASE_URL` and `SETUP_CODE` the app still works, on one device only: nothing
leaves the tablet and the Guardian side stays off.

## Sign-in: devices, not accounts

There is no email or password. A browser is linked to a role and keeps a session cookie.

1. **Student, first time.** She opens the app and enters her name and the `SETUP_CODE`. That device
   becomes the Student. This can happen once.
2. **Guardian.** On her tablet: Settings → Devices and sharing → Invite. That shows a code (works
   once, for 7 days). The Guardian opens the same URL on his phone and enters it.
3. **Another device, or a cleared browser.** Either side makes a "link code" (works once, for 15
   minutes) and it is entered on the new device.
4. **Everything lost.** On the code screen choose "Use the setup code".

Sessions are random tokens stored hashed, in an httpOnly cookie. Codes are stored hashed, expire,
work once and are rate-limited. Any device can be unlinked from Settings.

## Who can see and change what

The browser never talks to the database. Every request goes through an API route, and every route
goes through one module, `lib/server/access.ts`:

- Her plan, chapter progress, logs, scores and settings: she writes, the Guardian only reads.
- Day-by-day mood and sleep: never sent to a Guardian device. He gets weekly averages only.
- Reflections: sent to the Guardian only if she ticks "share".
- Nudges: the Guardian writes; she can only mark one seen or accepted.

`tests/access.test.ts` and `tests/testsAccess.test.ts` prove each rule against a real SQLite database.

### Tests set by the Guardian

- He writes a test (multiple choice, short, long or source-based questions) from **Guardian → Tests**.
  Questions can be typed, picked from the past-paper bank (★ repeated ones first), copied from an
  earlier test or a template. Nothing is generated.
- Model answers, marking points and the correct options are stored apart from the questions and are
  **never sent to her tablet** until he returns the checked test.
- She gets a card on Today, attempts it against a timer, and can type or photograph each answer.
  Photos are shrunk on the tablet (about 500 KB at most). Answers save as she goes and survive a
  reload or a dropped connection; when time runs out the test hands itself in.
- Multiple-choice questions are marked on the server at hand-in. He marks the rest, adds comments
  and "one thing to improve", and returns it. A score under 50% gives the test's chapters an extra
  revision slot in her plan.

## Project layout

```
app/         routes: student app under (student)/, Guardian under guardian/, API under api/
components/  UI pieces
data/        static seed data: subjects, chapters, papers, drill questions, quotes, CLAT links
lib/         pure logic: planner, priority, timers, dates, reports, alerts, client sync
lib/server/  everything that runs on the server: migrations, sign-in, access rules, sync
tests/       Vitest unit tests
public/      icons and web app manifest
```

## Status

Under active construction. This README is completed at hand-over.
