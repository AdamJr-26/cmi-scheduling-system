/**
 * Writes public/sample-data.json (used by "Load sample data" in the offline
 * app) from a MongoDB database, e.g. one filled by `npm run seed`.
 *
 *   node scripts/export-sample.mjs [--with-schedules]
 */
import fs from 'node:fs';
import mongoose from 'mongoose';

const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/cmi_scheduler_system';
const withSchedules = process.argv.includes('--with-schedules');
await mongoose.connect(uri);
const db = mongoose.connection.db;
const data = {};
for (const name of ['teachers', 'subjects', 'rooms', 'courses', 'schedules', 'settings']) {
  data[name] = name === 'schedules' && !withSchedules ? [] : await db.collection(name).find().toArray();
}
await mongoose.disconnect();
// pictures on disk don't exist offline
for (const t of data.teachers) if (t.image && !String(t.image).startsWith('data:')) t.image = '';
const file = { format: 'cmi-scheduler-backup', version: 1, app: 'CMI Scheduler', savedAt: new Date().toISOString(), data };
// ObjectIds become plain 24-character strings, dates ISO strings
fs.writeFileSync('public/sample-data.json', JSON.stringify(file));
console.log(Object.entries(data).map(([k, v]) => `${k}: ${v.length}`).join(', '));
