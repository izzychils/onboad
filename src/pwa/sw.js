/* The part of the installed app that runs without a page: it opens Onboad with
   no connection, and it shows notifications.

   It only looks after signing in and the workspace. The public website is left
   to the browser. It never keeps an answer from the backend, so no company
   record is ever stored on a phone or a computer.

   scripts/pwa.ts writes the real values here when the site is built. */
const { version, entry, shell, core, app, extras, api } = self.__ONBOAD__;

const FILES = 'onboad-files';
const EXTRAS = `onboad-extras-${version}`;
const LAST = '/__last-build';
const ours = new Set([...core, ...app, ...extras]);

const APP_PAGES = /^\/(app|o|account|sign-in|sign-up|signin|signup|verify-email|forgot-password|reset-password|recover-second-step|invite|create-company|choose-company|dashboard|tasks|team|reports|resources|profile)(\/|$)/;
const isAppPage = (address) => APP_PAGES.test(new URL(address).pathname);

/** A file that is gone is answered with a web page. That must never be kept as a script. */
const isFile = (answer) => answer.ok && !(answer.headers.get('content-type') ?? '').includes('text/html');

const keep = async (cache, path) => {
  if (await cache.match(path, { ignoreVary: true })) return;
  const answer = await fetch(path);
  if (!isFile(answer)) throw new Error(`Could not save ${path}`);
  await cache.put(path, answer);
};

/* ----------------------------------------------------------- a new version */

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const [files, more] = await Promise.all([caches.open(FILES), caches.open(EXTRAS)]);
      await Promise.all([...core.map((path) => keep(files, path)), ...extras.map((path) => keep(more, path))]);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const files = await caches.open(FILES);
      // A tab that is still on the version before this one keeps its files.
      const before = await files.match(LAST).then((saved) => saved?.json(), () => []);
      const wanted = new Set([...core, ...app, ...(before ?? []), LAST]);
      for (const request of await files.keys()) if (!wanted.has(new URL(request.url).pathname)) await files.delete(request);
      await files.put(LAST, new Response(JSON.stringify([...core, ...app])));
      for (const name of await caches.keys()) if (name.startsWith('onboad-extras-') && name !== EXTRAS) await caches.delete(name);
      await self.clients.claim();
      for (const page of await self.clients.matchAll({ type: 'window' })) page.postMessage({ type: 'version', entry });
    })()
  );
});

/** The pages someone has not opened yet, so they also work with no connection. */
const saveTheRest = async () => {
  const files = await caches.open(FILES);
  for (const path of app) await keep(files, path).catch(() => undefined);
};

/* ---------------------------------------------------------- opening a page */

const savedPage = () => new Response(shell, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

/** The newest version when the network answers in time, or the saved one. */
const openPage = async (event) => {
  const fresh = (async () => {
    const answer = await fetch(event.request);
    return answer.status >= 500 ? savedPage() : answer;
  })().catch(savedPage);
  const slow = new Promise((resolve) => setTimeout(() => resolve(savedPage()), 5000));
  return Promise.race([fresh, slow]);
};

const openFile = async (request, name) => {
  const cache = await caches.open(name);
  const saved = await cache.match(request, { ignoreVary: true });
  if (saved) return saved;
  const answer = await fetch(request);
  if (!isFile(answer)) return new Response('', { status: 404 });
  if (answer.status === 200 && ours.has(new URL(request.url).pathname)) await cache.put(request, answer.clone()).catch(() => undefined);
  return answer;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const address = new URL(request.url);
  if (request.method !== 'GET' || address.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (isAppPage(request.url)) event.respondWith(openPage(event));
  } else if (address.pathname.startsWith('/assets/')) event.respondWith(openFile(request, FILES));
  else if (extras.includes(address.pathname)) event.respondWith(openFile(request, EXTRAS));
});

/* ------------------------------------------------------------ notifications */

/** The sign-in cookie goes along, as it does from a page. */
const tell = (path, body) =>
  fetch(`${api}/api/v1${path}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const words = (value, longest) => (typeof value === 'string' ? value.trim().slice(0, longest) : '');

/** Only a page inside the app. Anything else opens Home. */
const inside = (link) => {
  if (typeof link !== 'string' || !link.startsWith('/') || link.includes('\\')) return '/app';
  const address = new URL(link, self.location.origin);
  return address.origin === self.location.origin && /^\/(app|o|account)(\/|$)/.test(address.pathname) ? address.pathname + address.search : '/app';
};

const tellPages = async (message) => {
  for (const page of await self.clients.matchAll({ type: 'window' })) if (isAppPage(page.url)) page.postMessage(message);
};

const show = async (event) => {
  let note = {};
  try {
    note = event.data?.json() ?? {};
  } catch {
    // Browsers insist on showing something for every push, so show the plain words below.
  }
  const tag = words(note.tag, 120);
  const at = Date.parse(note.at);
  await self.registration.showNotification(words(note.title, 90) || 'Onboad', {
    body: words(note.body, 180) || (note.title ? '' : 'Something new is waiting for you.'),
    icon: '/icons/app-192.png',
    badge: '/icons/badge-96.png',
    timestamp: Number.isNaN(at) ? Date.now() : at,
    data: { url: inside(note.url), alertId: words(note.alertId, 80) },
    ...(tag ? { tag, renotify: true } : {}),
  });
  if (Number.isInteger(note.unread)) await (note.unread > 0 ? self.navigator.setAppBadge?.(note.unread) : self.navigator.clearAppBadge?.());
  await tellPages({ type: 'news' });
};

/** Opening the notification is the same as opening the alert in the bell. */
const markRead = async (url, alertId) => {
  const org = url.match(/^\/o\/([^/?]+)/)?.[1];
  if (!api || !org || !alertId) return;
  await tell(`/orgs/${org}/alerts/read`, { ids: [alertId] });
  await tellPages({ type: 'news' });
};

self.addEventListener('push', (event) => event.waitUntil(show(event).catch(() => undefined)));

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url: link, alertId } = event.notification.data ?? {};
  const url = inside(link);
  event.waitUntil(markRead(url, alertId).catch(() => undefined));
  event.waitUntil(
    (async () => {
      const pages = (await self.clients.matchAll({ type: 'window' })).filter((page) => isAppPage(page.url));
      const page = pages.find((p) => p.focused) ?? pages.find((p) => p.visibilityState === 'visible') ?? pages[0];
      if (!page) return self.clients.openWindow(url);
      page.postMessage({ type: 'open', url });
      return page.focus().catch(() => undefined);
    })()
  );
});

/** Browsers may replace the address they gave out. The backend needs the new one. */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const before = event.oldSubscription;
      const key = before?.options?.applicationServerKey;
      const now = event.newSubscription ?? (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
      if (!now || !api) return;
      const { endpoint, keys, expirationTime } = now.toJSON();
      await tell('/me/push/devices', { endpoint, keys, expiresAt: expirationTime ? new Date(expirationTime).toISOString() : null, replaces: before?.endpoint ?? null, keep: true });
    })().catch(() => undefined) // The app sends the address again the next time it opens.
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'save-the-rest') event.waitUntil(saveTheRest());
});
