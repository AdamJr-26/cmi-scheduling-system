This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

# Offline version (branch `offline-pwa`)

This branch is a **fully offline app** (a PWA): no server, no database, no
login. Like an Excel file, everything is saved on the device, in the browser
(IndexedDB). It can be installed from the browser ("Install app") and then
opens and works without internet. The online version (MongoDB server) is on
the `auto-schedule` branch.

- **Any school can use it.** On first run choose *Set up my school* (school
  name, short name, logo, and the levels offered: College and/or Senior
  High), *Try it with sample data*, or *Open a backup file*. The name and
  logo appear in the sidebar and on printed timetables; levels a school
  doesn't offer are hidden everywhere. Change them later on **School setup**.
  The profile is saved with the data (`settings` / `school-profile`), so it
  travels in backup files.
- **Data & backup** page (sidebar): *Save backup* downloads one `.json` file
  with everything; *Open backup* loads one (e.g. on another computer). Data
  lives only in that browser, so keep backups; clearing the browser's site
  data deletes it. The app reminds you after many changes.
- Every page works offline, including Auto-schedule, School rules,
  Timetables (print / PDF / CSV) and the drag-and-drop scheduler.

```bash
npm install
npm run build   # static app in out/ (+ out/precache.json for offline use)
npm start       # serves out/ on http://localhost:3001 (PORT=... to change)
npm run dev     # development, http://localhost:3000
```

`out/` can be put on any static host (Netlify, Cloudflare Pages, GitHub
Pages, a school web server). Two routes must fall back to their pre-built
page: `/courses/*` → `/courses/[course].html` and `/scheduler/schedule/*` →
`/scheduler/schedule/[course].html` (`scripts/serve-offline.mjs` does this).
Installing as an app and the offline cache need HTTPS (or `localhost`).

## Versions and releasing

The app version (`package.json` → `version`, shown in the sidebar and on
Data & backup) and the **data format** (`DATA_FORMAT` in
`src/lib/data-format.mjs`) are written into the browser data and into every
backup file. Opening older data runs the upgrade steps in `MIGRATIONS`
(format 1 → 2 → 3 ...), keeping a safety copy of the browser data first.
Data or backups from a newer version are not touched; the app asks to be
updated. See `CHANGELOG.md` for what each version changed.

Release checklist:

1. Bump `version` in `package.json` (1.0.1 fixes, 1.1.0 features,
   2.0.0 big changes) and add an entry to `CHANGELOG.md`.
2. If the update changes how data is stored (a new field, renamed field, new
   collection...): add `MIGRATIONS[n]` (format n → n+1) and set
   `DATA_FORMAT = n + 1`. Never edit a released step; add a new one.
3. `npm run build && npm start`, open the app, **Save backup**, and save the
   file as `test/backups/format-<n>_app-<version>.json`.
4. `npm run test:backups` must pass (every saved backup still opens), then
   publish `out/`. Open apps pick up the update and offer to reload.

**How it works:** the original API handlers (`src/api/`) and data-access code
(`src/lib/model/`) run in the browser. `next.config.js` swaps `mongoose` for
`src/offline/mongoose-shim.js`, which keeps the collections in IndexedDB
(`src/offline/store.js`) and answers MongoDB queries, updates and
aggregations with [mingo](https://github.com/kofrasa/mingo), with fixes
where mingo differs from MongoDB (`$lookup` with `localField` + `pipeline`,
computed fields in `$project`, cross-type comparisons). `fetch('/api/...')`
is answered in the page by `src/offline/api-router.js`, and `public/sw.js`
caches the app. The sample school comes from `public/sample-data.json`
(`npm run export:sample` rebuilds it from a MongoDB database, e.g. after
`npm run seed`).

# Online version: Getting Started

Install [Node.js](https://nodejs.org/en)
Install [VS Code](https://code.visualstudio.com/) or any code editor.

# Database

The app reads its connection string from `MONGODB_URI` in `.env.local`.
If it is not set, it connects to a local server at
`mongodb://127.0.0.1:27017/cmi_scheduler_system`.

- Local: install MongoDB Community Server (e.g. `winget install MongoDB.Server`); it runs as a Windows service on port 27017.
- Atlas / online: put your connection string in `.env.local`:

```bash
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/cmi_scheduler_system
```

## Sample data

Fill an empty database with sample rooms, teachers, subjects, courses and
1st-semester schedules:

```bash
npm run seed
```

To wipe the existing teachers, subjects, rooms, courses and schedules and
start over with fresh sample data:

```bash
npm run seed -- --reset
```

Add `--no-schedules` to leave the timetable empty, e.g. to try Auto-schedule:

```bash
npm run seed -- --reset --no-schedules
```

Sample teachers are given subjects by capacity (full-time up to about 21
hours a week, part-time up to 60% of their available hours), so the whole
timetable can be scheduled.

## Auto-schedule

On the **Scheduler** page, click **Auto-schedule**, choose the semester,
courses, school days and hours, then **Preview**. It fills only the class
hours that are still missing, never moves existing schedules, never
double-books a teacher, room or section, and keeps part-time teachers inside
their available hours. Subjects it can't place are listed with the reason.
Nothing is saved until you click **Save**; you can then adjust anything in the
drag-and-drop scheduler. The solver is in `src/lib/auto-scheduler/solver.mjs`.

### School rules

The **School rules** page (sidebar) sets what Auto-schedule must follow:
school days, opening and closing time, breaks (lunch, recess, flag ceremony,
each with its own days), the most hours a teacher can teach per day and in a
row, the most class hours per section per day, and the longest single class.
Changing the rules doesn't move classes that are already scheduled.

To double-check every saved schedule for conflicts and School rules
(read-only):

```bash
npm run check:schedules
```

# Setup for Development

Navigate to the project folder and open a terminal then enter the following commands:

```bash
# install dependencies
npm install
```

```bash
# run the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

# Compile and Minify for Production

```bash
# install dependencies
npm run build
```

```bash
# run the production server
npm run start
```

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Todo

- [ ] Fix done button
