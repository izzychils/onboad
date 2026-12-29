import type { TenantData } from '../types/workspace';
import { createSeed } from '../data/seed';

/**
 * The sample companies, kept in this browser. Two things use them: the screens
 * whose backend is not built yet, and the stand-in backend that runs the site
 * when no backend address is set. Both see the same data.
 */

const DATA_KEY = 'onboad.workspace.v2';
const SESSION_KEY = 'onboad.sample.session.v1';

export const DEFAULT_ORG = 'mecurixtech';
export const DEFAULT_MEMBER = 'u6';

type Tenants = Record<string, TenantData>;

const read = <T,>(key: string): T | null => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or switched off. The session still works.
  }
};

/** Records that can be edited, each with a number that goes up on every save. */
const NUMBERED = ['units', 'members', 'teams', 'accounts', 'transactions', 'invoices', 'bankImports', 'bankRows', 'budgets', 'expenseRequests', 'recurring', 'projects', 'tasks', 'goals', 'customers'] as const;

export const versionOf = (record: { version?: number }): number => record.version ?? 1;

/** Two people can edit the same thing. The number shows who was second. */
const numbered = (before: TenantData | undefined, after: TenantData): TenantData => {
  if (!before) return after;
  const next: TenantData = { ...after };
  for (const key of NUMBERED) {
    if (before[key] === after[key]) continue;
    const old = new Map<string, { version?: number }>(before[key].map((record) => [record.id, record]));
    const records = after[key].map((record) => {
      const was = old.get(record.id);
      return was && was !== record ? { ...record, version: versionOf(was) + 1 } : record;
    });
    Object.assign(next, { [key]: records });
  }
  if (before.org !== after.org) next.org = { ...after.org, version: versionOf(before.org) + 1 };
  return next;
};

let tenants: Tenants = read<Tenants>(DATA_KEY) ?? createSeed();
let timer = 0;
const listeners = new Set<() => void>();

export const store = {
  all: () => tenants,
  get: (org: string): TenantData | undefined => tenants[org],
  set: (org: string, data: TenantData) => {
    tenants = { ...tenants, [org]: numbered(tenants[org], data) };
    window.clearTimeout(timer);
    timer = window.setTimeout(() => write(DATA_KEY, tenants), 250);
    listeners.forEach((listener) => listener());
  },
  reset: () => {
    tenants = createSeed();
    write(DATA_KEY, tenants);
    listeners.forEach((listener) => listener());
  },
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

/** Who the sample site thinks is signed in. There is no real account behind it. */
export interface SampleSession {
  memberId: string;
  out: boolean;
}

export const sampleSession = {
  get: (): SampleSession => ({ memberId: DEFAULT_MEMBER, out: false, ...read<SampleSession>(SESSION_KEY) }),
  set: (change: Partial<SampleSession>) => write(SESSION_KEY, { ...sampleSession.get(), ...change }),
};
