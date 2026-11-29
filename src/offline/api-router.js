/**
 * Answers the app's fetch('/api/...') calls inside the browser, using the same
 * handlers the server used to run (src/api/**) on top of the offline database.
 * Pages and components keep calling the same URLs and don't know the
 * difference.
 */
import { whenReady, persistNow, importBackup, exportBackup } from './store';

// static paths before dynamic ones (e.g. /courses/search before /courses/[course])
const ROUTES = [
  ['/api/auto-schedule', () => import('@/api/auto-schedule')],
  ['/api/overview', () => import('@/api/overview')],
  ['/api/school-rules', () => import('@/api/school-rules')],
  ['/api/school-profile', () => import('@/api/school-profile')],
  ['/api/setup-status', () => import('@/api/setup-status')],
  ['/api/timetables', () => import('@/api/timetables')],
  ['/api/courses', () => import('@/api/courses/index')],
  ['/api/courses/search', () => import('@/api/courses/search')],
  ['/api/courses/status', () => import('@/api/courses/status/index')],
  ['/api/courses/[course]', () => import('@/api/courses/[course]')],
  ['/api/rooms', () => import('@/api/rooms/index')],
  ['/api/rooms/search', () => import('@/api/rooms/search/index')],
  ['/api/rooms/[code]', () => import('@/api/rooms/[code]')],
  ['/api/schedules', () => import('@/api/schedules/index')],
  ['/api/schedules/reset', () => import('@/api/schedules/reset')],
  ['/api/subjects', () => import('@/api/subjects/index')],
  ['/api/subjects/search', () => import('@/api/subjects/search/index')],
  ['/api/teachers', () => import('@/api/teachers/index')],
  ['/api/teachers/card-info', () => import('@/api/teachers/card-info')],
  ['/api/teachers/dashboard', () => import('@/api/teachers/dashboard/index')],
  ['/api/teachers/search', () => import('@/api/teachers/search/index')],
];

function match(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  const parts = path.split('/');
  for (const [pattern, load] of ROUTES) {
    const p = pattern.split('/');
    if (p.length !== parts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < p.length; i++) {
      const dyn = /^\[(\w+)\]$/.exec(p[i]);
      if (dyn) params[dyn[1]] = decodeURIComponent(parts[i]);
      else if (p[i] !== parts[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { load, params };
  }
  return null;
}

/** Run one request against the offline handlers; returns a fetch Response. */
export async function handleApiRequest(url, init = {}) {
  await whenReady();
  const route = match(url.pathname);
  const json = (status, body) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (!route) {
    return json(404, { code: 404, success: false, errorMessage: 'Not found', data: null });
  }

  const method = (init.method || 'GET').toUpperCase();
  let body = init.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      /* keep as text */
    }
  }
  const query = { ...Object.fromEntries(url.searchParams.entries()), ...route.params };
  const req = { method, query, body: body ?? {}, headers: init.headers || {}, url: url.pathname + url.search };

  let status = 200;
  let payload;
  const res = {
    status(code) {
      status = code;
      return res;
    },
    json(data) {
      payload = data;
      return res;
    },
    send(data) {
      payload = data;
      return res;
    },
    end(data) {
      payload = data;
      return res;
    },
    setHeader() {
      return res;
    },
  };

  try {
    const mod = await route.load();
    await mod.default(req, res);
  } catch (error) {
    console.error('[offline api]', url.pathname, error);
    status = 500;
    payload = { code: 500, success: false, errorMessage: error.message || 'Something went wrong', error: error.name, data: null };
  }
  if (method !== 'GET') await persistNow();
  return json(status, payload ?? null);
}

/** Route this page's fetch('/api/...') calls to the offline handlers. */
export function installOfflineApi() {
  if (typeof window === 'undefined' || window.__offlineApi) return;
  window.__offlineApi = true;
  // for automated tests in development only
  if (process.env.NODE_ENV !== 'production') window.__offline = { importBackup, exportBackup };
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, window.location.origin);
    if (url.origin === window.location.origin && url.pathname.startsWith('/api/')) {
      const requestInit = input instanceof Request ? { method: input.method, headers: input.headers, ...init } : init;
      return handleApiRequest(url, requestInit);
    }
    return realFetch(input, init);
  };
}
