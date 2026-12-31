import { useEffect, useSyncExternalStore } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import { SAMPLE } from './api/client';
import { refresh, useApi } from './api/query';

export interface Alert {
  id: string;
  title: string;
  body: string;
  /** The page inside /o/{org}/. */
  link: string;
  at: string;
  read: boolean;
  ruleId?: string | null;
}

export interface AlertsPage {
  unread: number;
  unreadMessages: number;
  alerts: Alert[];
  next: string | null;
}

/* The backend does not have alerts yet. Asking on every page would only fill
   the log with "not found", so the bell asks when it is opened. Once it gets an
   answer, this browser remembers, and from then on asks as soon as Onboad opens. */
const KEY = 'onboad.alerts.v1';
const remembered = () => {
  try {
    return window.localStorage.getItem(KEY) === 'yes';
  } catch {
    return false;
  }
};
let asking = SAMPLE || remembered();
const watchers = new Set<() => void>();
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};
const setAsking = (value: boolean) => {
  asking = value;
  watchers.forEach((watcher) => watcher());
};
const remember = (yes: boolean) => {
  try {
    if (yes) window.localStorage.setItem(KEY, 'yes');
    else window.localStorage.removeItem(KEY);
  } catch {
    // Without storage the bell asks again next time.
  }
};

export const askForAlerts = () => setAsking(true);

/** The bell and the count beside Messages. `ready` is false until the backend has alerts. */
export const useAlerts = (): AlertsPage & { ready: boolean; loading: boolean } => {
  const { at } = useWorkspace();
  const on = useSyncExternalStore(watch, () => asking);
  const { data, error, loading } = useApi<AlertsPage>(on ? at('/alerts') : null);
  const missing = error?.status === 404;
  useEffect(() => {
    if (SAMPLE) return;
    if (data) remember(true);
    if (missing) {
      remember(false);
      setAsking(false);
    }
  }, [data, missing]);
  useEffect(() => {
    if (!SAMPLE) return;
    const again = () => void refresh('/alerts');
    window.addEventListener('onboad:read', again);
    return () => window.removeEventListener('onboad:read', again);
  }, []);
  return { ...(data ?? { unread: 0, unreadMessages: 0, alerts: [], next: null }), ready: Boolean(data), loading: on && loading && !data };
};
