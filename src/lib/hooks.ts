import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import type { ID } from '../types/workspace';

/** Paths inside a company are written without the "/o/company" part. */
export const useOrgPath = () => {
  const { org } = useWorkspace();
  const { pathname } = useLocation();
  const root = `/o/${org}/`;
  return {
    path: pathname.startsWith(root) ? pathname.slice(root.length).replace(/\/$/, '') : '',
    to: useCallback((path: string) => root + path, [root]),
  };
};

export const useOrgNavigate = () => {
  const { org } = useWorkspace();
  const navigate = useNavigate();
  return useCallback((path: string, company = org) => navigate(`/o/${company}/${path}`), [navigate, org]);
};

/** `?new=1` opens the create form, so quick create works from any page. */
export const useCreateFlag = (allowed = true): [boolean, (open: boolean) => void] => {
  const [params, setParams] = useSearchParams();
  const set = (open: boolean) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (open) next.set('new', '1');
        else next.delete('new');
        return next;
      },
      { replace: true }
    );
  return [allowed && params.get('new') === '1', set];
};

/* When each room was last read. Kept per browser, not in the shared data. */
const READ_KEY = 'onboad.read.v1';
type ReadMarks = Record<string, string>;
const marks = (): ReadMarks => {
  try {
    return JSON.parse(window.localStorage.getItem(READ_KEY) ?? '{}') as ReadMarks;
  } catch {
    return {};
  }
};

export const markRoomRead = (key: string, at: string) => {
  const all = marks();
  if ((all[key] ?? '') >= at) return;
  try {
    window.localStorage.setItem(READ_KEY, JSON.stringify({ ...all, [key]: at }));
  } catch {
    // Nothing to do: the badge simply stays.
  }
  window.dispatchEvent(new Event('onboad:read'));
};

/** Unread chat and notification counts for the badges. */
export const useUnread = () => {
  const { view, me, org } = useWorkspace();
  const [read, setRead] = useState<ReadMarks>(marks);
  useEffect(() => {
    const refresh = () => setRead(marks());
    window.addEventListener('onboad:read', refresh);
    return () => window.removeEventListener('onboad:read', refresh);
  }, []);

  return useMemo(() => {
    const rooms = new Map<ID, number>();
    // Answering a chat means you have read what came before.
    const answered = new Map<ID, string>();
    for (const message of view.messages) {
      if (message.authorId === me.id && message.at > (answered.get(message.conversationId) ?? '')) answered.set(message.conversationId, message.at);
    }
    for (const message of view.messages) {
      if (message.authorId === me.id || message.deleted) continue;
      // Anything from before the last two days of sample chat counts as read.
      const since = read[`${org}:${me.id}:${message.conversationId}`] ?? '2026-12-23T00:00:00Z';
      if (message.at > since && message.at > (answered.get(message.conversationId) ?? '')) rooms.set(message.conversationId, (rooms.get(message.conversationId) ?? 0) + 1);
    }
    return {
      rooms,
      messages: Array.from(rooms.values()).reduce((a, b) => a + b, 0),
      notifications: view.notifications.filter((n) => !n.read).length,
    };
  }, [view.messages, view.notifications, me.id, org, read]);
};

export const useIsPhone = () => {
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 760px)');
    const update = () => setPhone(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
};
