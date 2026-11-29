/**
 * After `next build` (static export to out/), list every file the offline app
 * needs so the service worker (public/sw.js) can cache them, and give the list
 * a version that changes whenever any file changes.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const OUT = path.join(process.cwd(), 'out');
const SKIP = [/^\/sw\.js$/, /^\/precache\.json$/, /\.tmp\.json$/, /\.map$/, /^\/images\/teachers\//];
const files = [];
const hash = crypto.createHash('sha256');
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else {
      const url = '/' + path.relative(OUT, full).split(path.sep).join('/');
      if (SKIP.some((re) => re.test(url))) continue;
      files.push(url);
      hash.update(url).update(fs.readFileSync(full));
    }
  }
};
walk(OUT);
const version = hash.digest('hex').slice(0, 12);
fs.writeFileSync(path.join(OUT, 'precache.json'), JSON.stringify({ version, files }));
// stamp the build into the service worker so installed apps pick up this release
const swPath = path.join(OUT, 'sw.js');
const appVersion = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
fs.writeFileSync(swPath, fs.readFileSync(swPath, 'utf8').replace("const BUILD = 'dev';", `const BUILD = '${appVersion}+${version}';`));
const size = files.reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`precache.json: ${files.length} files, ${(size / 1024 / 1024).toFixed(1)} MB, version ${version}`);
