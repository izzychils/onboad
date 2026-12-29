import type { ID, TenantData } from '../types/workspace';

/* When each room was last read. Kept per browser, not in the shared data. */
const READ_KEY = 'onboad.read.v1';
export type ReadMarks = Record<string, string>;

export const readMarks = (): ReadMarks => {
  try {
    return JSON.parse(window.localStorage.getItem(READ_KEY) ?? '{}') as ReadMarks;
  } catch {
    return {};
  }
};

export const markRoomRead = (key: string, at: string) => {
  const all = readMarks();
  if ((all[key] ?? '') >= at) return;
  try {
    window.localStorage.setItem(READ_KEY, JSON.stringify({ ...all, [key]: at }));
  } catch {
    // Nothing to do: the badge simply stays.
  }
  window.dispatchEvent(new Event('onboad:read'));
};

/** Unread messages in each room for one person. */
export const unreadRooms = (view: TenantData, meId: ID, org: string, read: ReadMarks): Map<ID, number> => {
  const rooms = new Map<ID, number>();
  // Answering a chat means you have read what came before.
  const answered = new Map<ID, string>();
  for (const message of view.messages) {
    if (message.authorId === meId && message.at > (answered.get(message.conversationId) ?? '')) answered.set(message.conversationId, message.at);
  }
  for (const message of view.messages) {
    if (message.authorId === meId || message.deleted) continue;
    // Anything from before the last two days of sample chat counts as read.
    const since = read[`${org}:${meId}:${message.conversationId}`] ?? '2026-12-23T00:00:00Z';
    if (message.at > since && message.at > (answered.get(message.conversationId) ?? '')) rooms.set(message.conversationId, (rooms.get(message.conversationId) ?? 0) + 1);
  }
  return rooms;
};
