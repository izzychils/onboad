import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActionError, send } from './client';

/* What the screens have loaded, kept by address. A page that opens again shows
   what it had and asks for the newest in the background. After any change the
   addresses on screen load again, so nothing is worked out twice. */

interface Loaded {
  data?: unknown;
  error?: ActionError;
  loading: boolean;
}

interface Entry {
  now: Loaded;
  ticket: number;
  at: number;
  watchers: Set<() => void>;
}

const FRESH_FOR = 15_000;
const entries = new Map<string, Entry>();
const NOTHING: Loaded = { loading: false };

const entryFor = (path: string): Entry => {
  let entry = entries.get(path);
  if (!entry) {
    entry = { now: { loading: true }, ticket: 0, at: 0, watchers: new Set() };
    entries.set(path, entry);
  }
  return entry;
};

const set = (entry: Entry, now: Loaded) => {
  entry.now = now;
  entry.watchers.forEach((watcher) => watcher());
};

const load = async (path: string, entry: Entry): Promise<void> => {
  const ticket = ++entry.ticket;
  entry.at = Date.now();
  if (!entry.now.loading) set(entry, { ...entry.now, loading: true });
  try {
    const data = await send('GET', path);
    if (ticket === entry.ticket) set(entry, { data, loading: false });
  } catch (reason) {
    if (ticket !== entry.ticket) return;
    const error = reason instanceof ActionError ? reason : new ActionError('This part could not be shown. Please try again.', 500, 'server_error');
    if (!(reason instanceof ActionError)) console.error(reason);
    // What someone may no longer see must leave the screen. A dropped line may not.
    const gone = error.status === 401 || error.status === 403 || error.status === 404;
    set(entry, { data: gone ? undefined : entry.now.data, error, loading: false });
  }
};

/** Loads everything on screen again and forgets the rest. */
export const refresh = (part = ''): Promise<void> => {
  const work: Array<Promise<void>> = [];
  entries.forEach((entry, path) => {
    if (!path.includes(part)) return;
    if (entry.watchers.size > 0) work.push(load(path, entry));
    else entries.delete(path);
  });
  return Promise.all(work).then(() => undefined);
};

/** Read from the link in an email, so it is the same whoever is signed in. */
const isPublic = (path: string) => path.startsWith('/invites/');

/** For signing out and changing company: nothing private may stay in memory. */
export const forget = () => {
  entries.forEach((entry, path) => {
    if (isPublic(path)) return;
    entry.ticket += 1;
    if (entry.watchers.size === 0) entries.delete(path);
    else set(entry, { loading: true });
  });
};

// Nothing tells the page about other people's work yet, so it looks again when
// someone comes back to the tab.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    entries.forEach((entry, path) => {
      if (entry.watchers.size > 0 && Date.now() - entry.at > 60_000) void load(path, entry);
    });
  });
}

export interface Query<T> {
  data?: T;
  error?: ActionError;
  /** True on the first load and while a newer answer is on its way. */
  loading: boolean;
  reload: () => void;
}

/**
 * Loads an address and keeps it up to date. Pass null to wait. With `keep`, the
 * last answer stays on screen while a new filter loads.
 */
export const useApi = <T,>(path: string | null, { keep = false } = {}): Query<T> => {
  const subscribe = useCallback(
    (watcher: () => void) => {
      if (path === null) return () => undefined;
      const entry = entryFor(path);
      entry.watchers.add(watcher);
      if (entry.at === 0 || entry.now.error || Date.now() - entry.at > FRESH_FOR) void load(path, entry);
      return () => {
        entry.watchers.delete(watcher);
      };
    },
    [path]
  );
  const now = useSyncExternalStore(subscribe, () => (path === null ? NOTHING : entryFor(path).now));

  const last = useRef<unknown>();
  useEffect(() => {
    if (now.data !== undefined) last.current = now.data;
  }, [now.data]);

  const data = now.data ?? (keep && !now.error ? last.current : undefined);
  const reload = useCallback(() => {
    if (path !== null) void load(path, entryFor(path));
  }, [path]);
  return { data: data as T | undefined, error: now.error, loading: now.loading, reload };
};

export interface Pages<Row, Answer> extends Query<Answer> {
  rows: Row[];
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => Promise<void>;
}

/**
 * A long list, a page at a time. `summary` and everything else beside the rows
 * comes from the first page, which is the only one that has it.
 */
export const usePages = <Row, Answer extends { next: string | null }>(path: string | null, pick: (answer: Answer) => Row[]): Pages<Row, Answer> => {
  const first = useApi<Answer>(path, { keep: true });
  const [extra, setExtra] = useState<{ after: Answer; rows: Row[]; next: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const more = extra && extra.after === first.data ? extra : null;
  const next = more ? more.next : first.data?.next ?? null;
  const picker = useRef(pick);
  picker.current = pick;

  const rows = useMemo(() => (first.data ? [...picker.current(first.data), ...(more?.rows ?? [])] : []), [first.data, more]);

  const loadMore = async () => {
    if (path === null || !next || !first.data || loadingMore) return;
    const after = first.data;
    setLoadingMore(true);
    try {
      const answer = await send<Answer>('GET', `${path}${path.includes('?') ? '&' : '?'}next=${encodeURIComponent(next)}`);
      setExtra((prev) => ({ after, rows: [...(prev?.after === after ? prev.rows : []), ...picker.current(answer)], next: answer.next }));
    } finally {
      setLoadingMore(false);
    }
  };
  return { ...first, rows, hasMore: Boolean(next), loadingMore, loadMore };
};
