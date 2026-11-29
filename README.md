This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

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
