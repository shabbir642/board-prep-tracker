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
| `CRON_SECRET` | server | At least 16 characters. Vercel Cron sends it as `Authorization: Bearer …` when it calls the report and alert routes; without it those routes refuse everyone. |
| `NEXT_PUBLIC_GUARDIAN_INVITE` | build | Optional. Set to `1` to show the "Invite" button in Settings. Off by default. |

Never commit real values. `.env*` files are git-ignored except `.env.example`.

Without `TURSO_DATABASE_URL` and `SETUP_CODE` the app still works, on one device only: nothing
leaves the tablet and the Guardian side stays off.

## Sign-in: devices, not accounts

There is no email or password. A browser is linked to a role and keeps a session cookie.

1. **Student, first time.** She opens the app and enters her name and the `SETUP_CODE`. That device
   becomes the Student. This can happen once.
2. **Guardian (switched off).** Inviting a Guardian is hidden unless the app is built with
   `NEXT_PUBLIC_GUARDIAN_INVITE=1`. With it on: on her tablet, Settings → Devices and sharing → Invite. That shows a code (works
   once, for 7 days). The Guardian opens the same URL on his phone and enters it.
3. **Another device, or a cleared browser.** Either side makes a "link code" (works once, for 15
   minutes) and it is entered on the new device.
4. **Everything lost.** On the code screen choose "Use the setup code".

Sessions are random tokens stored hashed, in an httpOnly cookie. Codes are stored hashed, expire,
work once and are rate-limited. Any device can be unlinked from Settings.

### Starting over

`/start-over` erases everything on the server (plan, progress, scores, check-ins, tests, answer
photos, reports) and unlinks every device, so the next device to enter the setup code becomes the
Student again. It asks for the setup code and cannot be undone. Use it to clear a trial run before
her real first use. The page is not linked from anywhere in the app.

The device you run it on is wiped too. A Guardian device clears its own copy the next time it is
opened. Any other browser that was used as the Student still holds its saved copy: open
`/start-over` there as well.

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

### Weekly report and alerts

Two scheduled jobs (`vercel.json`) run on the server. Both need `CRON_SECRET`.

| Job | When (IST) | What it does |
|---|---|---|
| `/api/cron/weekly-report` | Sunday, about 7 pm | Builds the week's one-page report and saves it under **Guardian → Reports**. Past weeks are kept. |
| `/api/cron/daily-alerts` | Every day, about 9 pm | Raises at most one alert, shown at the top of the Guardian dashboard. |

On Vercel's Hobby plan a job runs once a day, at some point within its hour.

- The report covers the week against the plan, what she finished, what slipped, mock and test
  scores, the streak, the top three chapters for next week and one suggested thing to say or do.
  "Download report (PDF)" uses the browser's print screen (Save as PDF). He can also build the
  current week's report at any time.
- Alerts: low mood three days running, no study for two days, a mock more than 15 points under
  target, more than 30% behind the plan for the week, a test waiting to be checked. Each kind can be
  switched off on the Reports page. The same thing is not repeated for four days.
- **No email is sent in this version.** `lib/report.ts` already renders the report as HTML, so a
  mailer can be added later without changing the rules.
- To run a job by hand: in Vercel, open the project's Settings → Cron Jobs and press **Run** beside
  the job. From a terminal: `curl -H "Authorization: Bearer $CRON_SECRET" https://<your-app>/api/cron/weekly-report`

## Project layout

```
app/         routes: student app under (student)/, Guardian under guardian/, API under api/
components/  UI pieces
data/        static seed data: subjects, chapters, papers, drill questions, quotes, CLAT links
lib/         pure logic: planner, priority, timers, dates, reports, alerts, client sync
lib/server/  everything that runs on the server: migrations, sign-in, access rules, sync
tests/       Vitest unit tests; tests/e2e holds the Playwright flow
public/      icons and web app manifest
```

## Offline and installing

- Every screen is a static page that reads and writes a local database on the device
  (IndexedDB). A service worker (`public/sw.js`) saves every screen and its code the first time
  the app is opened online, and again after each new deployment.
- With no internet she can open the app, tick tasks, run timers, do check-ins, attempt a test she
  has already started and log papers. Changes are queued and sent when the connection returns.
- Never stored by the service worker: anything under `/api` (her data, sign-in, answer photos)
  and other websites (NCERT, CBSE links need internet).
- Install: **Settings → Install on this device**, or the browser menu
  (Samsung Internet: ☰ → Add to → Home screen; Chrome: ⋮ → Add to Home screen).
- Timers are worked out from the saved start time, so locking the screen or closing the app does
  not lose time. While a timer screen is open the app asks the tablet to keep the screen awake.
- Icons are drawn by `node scripts/make-icons.mjs`.

## Deploying (Vercel + Turso)

1. Import the GitHub repo in Vercel (framework: Next.js, no build settings to change).
2. In the Vercel project, add a **Turso** database from Storage / Marketplace. It sets
   `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Tables are created on first use.
3. Add `SETUP_CODE` (8+ characters) and `CRON_SECRET` (16+ characters) under
   Settings → Environment Variables, then redeploy.
4. Open the site on her tablet first and enter the setup code: the first device becomes the
   Student. Then make an invite code in Settings for the Guardian's phone.

Pushes to `main` deploy automatically. CI (`.github/workflows/ci.yml`) runs lint, unit tests, a
production build and the Playwright flows on every push.

## Checks

- Live site: https://board-prep-tracker-bay.vercel.app
- `node scripts/live-check.mjs <url>`: uses a deployed copy the way she would, at the tablet's
  three shapes (1340×800, 800×1340, 670×800): onboarding, two tasks done, exam timer, mock score,
  backup export, reload, install files, layout and touch-target sizes, and use with the internet
  off. It never links to the server, so it leaves nothing in the database.

- `npm test`: planner, priority, timers, streaks, reports, alerts, access rules, tests feature.
- `npm run test:e2e`: (1) the app used with the network switched off; (2) Guardian sets a test →
  she attempts it with a photo → the clock hands it in → he checks it → she sees the result, plus
  the cron jobs, alerts and the weekly report.
- Lighthouse (mobile, production build): Today 100 / 100 / 100 and onboarding 96 / 100 / 100 for
  Performance / Accessibility / Best Practices.

## Guides

**For her (tablet)**

1. Open the site, type your name and the setup code from your brother, and answer four short questions. Your plan is built.
2. Each day open **Today**: do a task, then tap **Done**, **Partly** or **Skip**. Missed work moves forward by itself.
3. Use **Focus timer** for study blocks and **Papers** for timed 3-hour papers; log the score and the chapters that cost marks.
4. A **Test from Bhai** card means he has set a test: start it when you have the time free, type or photograph your answers, and hand it in.
5. In the evening do the short check-in on Today. **Settings → What Bhai sees** shows exactly what he can see; your daily mood, sleep and notes stay yours.

**For the Guardian (phone or laptop)**

1. Ask her for an invite code (**Settings → Devices and sharing → Invite**), open the site on your phone and enter it.
2. **Dashboard** shows today's plan against done, the week, each subject and her shared notes. You can read everything there and change none of it.
3. Send a short nudge or suggest one focus chapter; she sees it on Today and can accept it.
4. **Tests**: write a test or use "Quick test on one chapter", send it, then check it under **To check** and return it with marks and one thing to improve.
5. **Reports** has a one-page report every Sunday evening and the alert switches. Use "Download report (PDF)" to keep a copy.

## Checklist for the real tablet (Samsung Internet and Chrome)

Do each line once in Samsung Internet and once in Chrome on the Galaxy Tab A9.

- [ ] Open the site, finish onboarding with the setup code, and see Today with a plan.
- [ ] Add to Home screen (Samsung Internet: ☰ → Add to → Home screen; Chrome: ⋮ → Add to Home screen). Open it from the icon: it should fill the screen with no address bar, and you should still be signed in. If the installed app asks for a code, make a link code in the browser copy (Settings → Devices and sharing) and enter it.
- [ ] Turn the tablet: landscape shows the menu on the left with two panes; portrait shows the tab bar at the bottom.
- [ ] Split screen with a PDF beside it: everything is still reachable, nothing scrolls sideways.
- [ ] Start a Focus timer, lock the screen for two minutes, unlock: the time has moved on by two minutes.
- [ ] Start a 3-hour paper timer, switch to another app and back: the timer is still right. Stop it.
- [ ] Turn on aeroplane mode, close and reopen the app, mark a task done, turn aeroplane mode off: the change reaches the Guardian dashboard within a minute.
- [ ] Attempt a test from the Guardian with one photo taken by the camera; hand it in; the Guardian can open and zoom the photo.
- [ ] Dark mode (Settings → Theme) is readable on every screen.
- [ ] Export a backup from Settings and find the file in Downloads.

## Not in this version

- Email: no magic-link sign-in, and the Sunday report and alerts are shown on the Guardian
  dashboard instead of being emailed.
- Web Push reminders. The daily reminder is a calendar file (.ics) she adds to her calendar.
