import { useEffect, useSyncExternalStore } from 'react';
import { ActionError, call, type Answer } from './api/client';
import { useApi } from './api/query';
import { hasWorker, needsAppFirst } from './pwa';

/* Notifications that arrive when Onboad is closed. The browser gives this
   device an address, the backend keeps it, and src/pwa/sw.js shows what comes. */

export type TopicId = 'approvals' | 'tasks' | 'messages' | 'support' | 'reminders';

export interface PushSettings {
  /** The public half of the key the backend signs every push with. */
  publicKey: string;
  topics: Array<{ id: TopicId; on: boolean }>;
}

/**
 * soon: the backend cannot send yet. no: this browser cannot. app-first: an
 * iPhone needs the app on its home screen. blocked: the person said no before.
 */
export type PushState = 'checking' | 'soon' | 'no' | 'app-first' | 'blocked' | 'off' | 'on' | 'problem';

const canPush = hasWorker && 'PushManager' in window && 'Notification' in window;

const current = async (): Promise<PushSubscription | null> => {
  if (!canPush) return null;
  const worker = await navigator.serviceWorker.getRegistration('/');
  return (await worker?.pushManager.getSubscription()) ?? null;
};

/* Whether this device is on, shared by every part that shows it. */
let subscribed: boolean | null = null;
const watchers = new Set<() => void>();
const setSubscribed = (value: boolean) => {
  subscribed = value;
  watchers.forEach((watcher) => watcher());
};
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};

export const usePush = (): { state: PushState; settings?: PushSettings } => {
  const { data, error } = useApi<PushSettings>('/me/push');
  const on = useSyncExternalStore(watch, () => subscribed);
  useEffect(() => {
    void current().then((found) => setSubscribed(found !== null), () => setSubscribed(false));
  }, []);
  const state = ((): PushState => {
    if (error && !data) return error.status === 404 ? 'soon' : 'problem';
    if (!data) return 'checking';
    if (needsAppFirst()) return 'app-first';
    if (!canPush) return 'no';
    if (Notification.permission === 'denied') return 'blocked';
    return on === null ? 'checking' : on && Notification.permission === 'granted' ? 'on' : 'off';
  })();
  return { state, settings: data };
};

const bytes = (key: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));

const sameKey = (subscription: PushSubscription, key: Uint8Array<ArrayBuffer>): boolean => {
  const used = subscription.options.applicationServerKey;
  return used !== null && used.byteLength === key.length && new Uint8Array(used).every((byte, i) => byte === key[i]);
};

const details = (subscription: PushSubscription) => {
  const { endpoint, keys, expirationTime } = subscription.toJSON();
  return { endpoint, keys, expiresAt: expirationTime ? new Date(expirationTime).toISOString() : null, replaces: null };
};

/** Must run straight from a click, or the browser will not ask the person. */
export const turnOn = async (publicKey: string): Promise<Answer<unknown>> => {
  if ((await Notification.requestPermission()) !== 'granted') throw new ActionError('Your browser did not allow notifications. You can change that in its settings for this site.');
  const key = bytes(publicKey);
  const { pushManager } = await navigator.serviceWorker.ready;
  let subscription = await pushManager.getSubscription();
  if (subscription && !sameKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  try {
    subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  } catch {
    throw new ActionError('Your browser could not turn on notifications. Check your connection and try again.');
  }
  try {
    const answer = await call('POST', '/me/push/devices', { ...details(subscription), keep: false });
    setSubscribed(true);
    return answer;
  } catch (reason) {
    // On here and off there would look as if it works.
    await subscription.unsubscribe().catch(() => undefined);
    setSubscribed(false);
    throw reason;
  }
};

export const turnOff = async (): Promise<Answer<unknown>> => {
  const subscription = await current();
  await subscription?.unsubscribe();
  setSubscribed(false);
  if (!subscription) return { data: null, message: '' };
  // This device is already quiet, so a lost connection here changes nothing.
  return call('POST', '/me/push/turn-off', { endpoint: subscription.endpoint }).catch(() => ({ data: null, message: 'Notifications are off on this device.' }));
};

export const sendTest = async (): Promise<Answer<unknown>> => call('POST', '/me/push/test', { endpoint: (await current())?.endpoint });

/** For signing out: nothing about the company may reach this device any more. */
export const leaveDevice = async (): Promise<void> => {
  const leave = async () => {
    const worker = canPush ? await navigator.serviceWorker.getRegistration('/') : undefined;
    (await worker?.getNotifications())?.forEach((note) => note.close());
    await navigator.clearAppBadge?.();
    await (await current())?.unsubscribe();
    setSubscribed(false);
  };
  // Signing out never waits long for this. The backend also drops the device.
  await Promise.race([leave().catch(() => undefined), new Promise((resolve) => window.setTimeout(resolve, 2000))]);
};

/**
 * Once each time the app opens. The backend links this device to the new
 * session. If someone else signed in here, it says no, and the device goes quiet.
 */
export const checkIn = async (): Promise<void> => {
  const subscription = await current();
  if (!subscription) return;
  const { data } = await call<{ on: boolean } | null>('POST', '/me/push/devices', { ...details(subscription), keep: true });
  if (data?.on === false) await leaveDevice();
};
