import { useSyncExternalStore } from 'react';

/* The app that people put on a phone or a computer. It covers signing in and
   the workspace. The public website is never part of it. */

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const agent = navigator.userAgent;
/** iPads say they are Macs, but a Mac has no touch screen. */
const IS_IPHONE = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
const IS_PHONE = IS_IPHONE || /Android/.test(agent);
const IS_CHROMIUM = /Chrome\//.test(agent);

const ownWindow = window.matchMedia('(display-mode: standalone)');

/** True when Onboad runs as an installed app and not in a browser tab. */
export const inApp = (): boolean => ownWindow.matches || (navigator as { standalone?: boolean }).standalone === true;

/** iPhones only allow notifications for an app on the home screen. */
export const needsAppFirst = (): boolean => IS_IPHONE && !inApp();

export const DEVICE = IS_PHONE ? 'phone' : 'computer';

/**
 * How this browser installs an app.
 * `now` opens the browser's own question. The others are steps to follow.
 */
export type InstallWay = 'installed' | 'now' | 'iphone' | 'mac' | 'android' | 'computer' | 'other';

let question: InstallPrompt | null = null;
let done = false;
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((watcher) => watcher());

window.addEventListener('beforeinstallprompt', (event) => {
  // Kept for our own button, so the browser does not ask on its own.
  event.preventDefault();
  question = event as InstallPrompt;
  tell();
});
window.addEventListener('appinstalled', () => {
  question = null;
  done = true;
  tell();
});
ownWindow.addEventListener('change', tell);

const wayNow = (): InstallWay => {
  if (done || inApp()) return 'installed';
  if (question) return 'now';
  if (IS_IPHONE) return 'iphone';
  if (IS_PHONE) return 'android';
  if (IS_CHROMIUM) return 'computer';
  return /Macintosh/.test(agent) && /Version\/(1[7-9]|[2-9]\d)/.test(agent) ? 'mac' : 'other';
};

const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};
export const useInstallWay = (): InstallWay => useSyncExternalStore(watch, wayNow);

/** Opens the browser's question. True when the person said yes. */
export const install = async (): Promise<boolean> => {
  const asked = question;
  if (!asked) return false;
  question = null; // The browser allows one use of each question.
  tell();
  await asked.prompt();
  return (await asked.userChoice).outcome === 'accepted';
};

/* ------------------------------------------------------- the part in the back */

/** Only a finished build has a service worker, so not while developing. */
export const hasWorker = import.meta.env.PROD && 'serviceWorker' in navigator;

const LOOK_EVERY = 30 * 60_000;

/** Starts the service worker, and looks for a new version now and then. */
export const startWorker = (): (() => void) => {
  if (!hasWorker) return () => undefined;
  let looked = Date.now();
  let worker: ServiceWorkerRegistration | undefined;
  void navigator.serviceWorker.register('/sw.js').then(
    async (registration) => {
      worker = registration;
      // An installed app keeps every page ready. A browser tab keeps what was opened, to save data.
      const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
      if (inApp() && !connection?.saveData) (await navigator.serviceWorker.ready).active?.postMessage({ type: 'save-the-rest' });
    },
    () => undefined // The site works the same without it.
  );
  const look = () => {
    if (document.visibilityState !== 'visible' || Date.now() - looked < LOOK_EVERY) return;
    looked = Date.now();
    void worker?.update().catch(() => undefined);
  };
  const timer = window.setInterval(look, LOOK_EVERY);
  document.addEventListener('visibilitychange', look);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', look);
  };
};

/** The first script of the version on screen, as the page names it. */
const running = (): string | null => {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src^="/assets/"]');
  return script ? new URL(script.src).pathname : null;
};

export type WorkerNews = { type: 'open'; url: string } | { type: 'news' } | { type: 'new-version' };

/** What the service worker tells the page. */
export const onWorkerNews = (hear: (news: WorkerNews) => void): (() => void) => {
  if (!hasWorker) return () => undefined;
  const listen = ({ data }: MessageEvent) => {
    if (data?.type === 'version') {
      if (data.entry !== running()) hear({ type: 'new-version' });
    } else if (data?.type === 'open' || data?.type === 'news') hear(data as WorkerNews);
  };
  navigator.serviceWorker.addEventListener('message', listen);
  return () => navigator.serviceWorker.removeEventListener('message', listen);
};

/** Adds the lines that make a page installable, and takes them away on the website. */
export const describeApp = (): (() => void) => {
  const lines = [
    { rel: 'manifest', href: '/app.webmanifest' },
    { rel: 'apple-touch-icon', href: '/icons/apple-180.png' },
  ].map((values) => Object.assign(document.createElement('link'), values));
  const name = Object.assign(document.createElement('meta'), { name: 'apple-mobile-web-app-title', content: 'Onboad' });
  document.head.append(...lines, name);
  return () => [...lines, name].forEach((line) => line.remove());
};
