/**
 * Backup compatibility test: every backup in test/backups/ (one saved from
 * each released version) must still open in the current version.
 *
 *   npm run test:backups
 *
 * Before each release: save a backup from the new version into test/backups/
 * (format-<n>_app-<version>.json) and run this.
 */
import fs from 'node:fs';
import path from 'node:path';

process.env.APP_VERSION = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const { BACKUP_KIND, DATA_FORMAT, NewerFormatError, backupFormat, checkData, migrateData } = await import('../src/lib/data-format.mjs');

let failed = 0;
const ok = (cond, message) => {
  console.log(`${cond ? '  ✓' : '  ✗'} ${message}`);
  if (!cond) failed++;
};

console.log(`Class Scheduler ${process.env.APP_VERSION}, data format ${DATA_FORMAT}`);

// 1. every saved backup opens
const dir = path.join('test', 'backups');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
ok(files.length > 0, `${files.length} saved backup(s) in ${dir}`);
for (const name of files) {
  const file = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  const format = backupFormat(file);
  console.log(`\n${name} (format ${format}${file.appVersion ? `, app ${file.appVersion}` : ', before versioning'})`);
  ok(file.format === BACKUP_KIND, 'is a Class Scheduler backup');
  try {
    const before = JSON.stringify(file.data);
    const { data, steps } = migrateData(file.data, format, { appVersion: file.appVersion });
    ok(JSON.stringify(file.data) === before, 'the file itself is not changed');
    ok(true, `opens in this version${steps.length ? ` (upgraded ${steps.join(', ')})` : ''}`);
    const problems = checkData(data);
    ok(!problems.length, problems.length ? `data problems: ${problems.slice(0, 5).join('; ')}` : 'data has the expected shape');
    const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
    ok(['teachers', 'subjects', 'rooms', 'courses'].every((c) => counts[c] === (file.data[c] || []).length), `nothing lost: ${JSON.stringify(counts)}`);
  } catch (error) {
    ok(false, `does not open: ${error.message}`);
  }
}

// 2. the upgrade machinery itself
console.log('\nUpgrade steps');
const steps = {
  1: (d) => ({ ...d, teachers: d.teachers.map((t) => ({ ...t, step1: true })) }),
  2: (d) => ({ ...d, teachers: d.teachers.map((t) => ({ ...t, step2: t.step1 === true })) }),
};
const input = { teachers: [{ _id: 'a', firstName: 'A' }] };
const r = migrateData(input, 1, { migrations: steps, target: 3 });
ok(r.steps.join() === '1->2,2->3' && r.data.teachers[0].step2 === true, 'run in order, each on the result of the one before');
ok(input.teachers[0].step1 === undefined, 'never change the original data');
ok(Array.isArray(r.data.schedules), 'missing collections are added as empty lists');
let threw = null;
try {
  migrateData(input, 5, { migrations: steps, target: 3, appVersion: '9.0.0' });
} catch (e) {
  threw = e;
}
ok(threw instanceof NewerFormatError && /update the app/i.test(threw.message), 'data from a newer version is refused with "update the app"');
threw = null;
try {
  migrateData(input, 1, { migrations: { 1: steps[1] }, target: 3 });
} catch (e) {
  threw = e;
}
ok(!!threw && /Missing upgrade step/.test(threw.message), 'a missing upgrade step is reported');

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll backup checks passed.');
process.exitCode = failed ? 1 : 0;
