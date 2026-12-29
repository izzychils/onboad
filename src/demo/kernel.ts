import type { Member, TenantData, Transaction } from '../types/workspace';
import { ActionError, type Method, type Refusal } from '../lib/api/client';
import { canFor, scopeData, type Can, type Permission } from '../lib/access';
import { uid } from '../lib/format';
import { store, versionOf } from './store';

/**
 * The stand-in backend. It gives the same answers as the real one, for the same
 * addresses, from the sample companies in this browser. It is only downloaded
 * when no backend address is set.
 */

export interface Call {
  params: Record<string, string>;
  q: URLSearchParams;
  body: unknown;
  headers: Record<string, string>;
}

type Change = (data: TenantData, context: { me: Member; now: string; can: Can }) => TenantData;

/** The sample rules only have a sentence. The backend also says which rule and which field. */
const CODES: Array<[RegExp, number, string, string | null]> = [
  [/second person has to approve/, 409, 'needs_approval', null],
  [/is closed|quarter is closed/, 409, 'quarter_closed', 'postingDate'],
  [/already has this reference/, 409, 'same_payment', 'externalRef'],
  [/^You recorded this one|^Someone else has to decide/, 403, 'needs_second_person', null],
  [/^Your role/, 403, 'not_allowed', null],
  [/^Only a |past editing|already issued/, 409, 'wrong_status', null],
  [/A match has to be exact/, 422, 'not_exact', 'transactionIds'],
  [/is still owed/, 409, 'too_much', 'amount'],
  [/^This invoice has payments/, 409, 'wrong_status', null],
  [/exchange rate/, 422, 'invalid', 'fxRate'],
  [/categories must add up/, 422, 'invalid', 'splits'],
  [/different account/, 422, 'invalid', 'toAccountId'],
  [/who paid you/, 422, 'invalid', 'counterparty'],
  [/after it has moved/, 422, 'invalid', 'occurredAt'],
  [/amount above zero/, 422, 'invalid', 'amount'],
  [/^Choose a customer/, 422, 'invalid', 'customerId'],
  [/due date is before/, 422, 'invalid', 'dueDate'],
  [/^Every line|^Discount and tax/, 422, 'invalid', 'lines'],
  [/when the term starts/, 422, 'invalid', 'termStart'],
];

const coded = (error: unknown): unknown => {
  if (!(error instanceof ActionError) || error.code !== 'conflict') return error;
  const rule = CODES.find(([words]) => words.test(error.message));
  return rule ? no(rule[1], rule[2], error.message, rule[3]) : error;
};

/** A call inside one company, by one person. */
export class OrgCall implements Call {
  readonly now = new Date().toISOString();
  readonly can: Can;
  private scoped: { of: TenantData; view: TenantData } | null = null;

  constructor(
    readonly org: string,
    readonly me: Member,
    readonly params: Record<string, string>,
    readonly q: URLSearchParams,
    readonly body: unknown,
    readonly headers: Record<string, string>
  ) {
    this.can = canFor(me);
  }

  /** The newest data, also right after a save. */
  get data(): TenantData {
    const data = store.get(this.org);
    if (!data) throw no(404, 'not_found', 'We could not find that company.');
    return data;
  }

  /** The same, without what this person may not see. */
  get view(): TenantData {
    const { data } = this;
    if (this.scoped?.of !== data) this.scoped = { of: data, view: scopeData(data, this.me) };
    return (this.scoped as { view: TenantData }).view;
  }

  need(permission: Permission, message: string) {
    if (!this.can(permission)) throw no(403, 'not_allowed', message);
  }

  everyUnit(message: string) {
    if (this.me.unitIds !== 'all') throw no(403, 'not_allowed', message);
  }

  /** Runs one change and writes it in the trail. A refusal leaves everything as it was. */
  save(action: string, object: string, change: Change) {
    let next: TenantData;
    try {
      next = change(this.data, { me: this.me, now: this.now, can: this.can });
    } catch (error) {
      throw coded(error);
    }
    store.set(this.org, { ...next, audit: [{ id: uid('au'), at: this.now, by: this.me.id, action, object }, ...next.audit] });
  }

  /** The body, checked against the record it is about. */
  fresh<T>(record: { version?: number }): T {
    const body = this.body as T & { version?: number };
    if (body.version !== versionOf(record)) throw no(409, 'changed', 'Someone changed this while you had it open. Load the newest first.');
    const { version: _version, ...rest } = body;
    return rest as unknown as T;
  }
}

export const no = (status: number, code: string, message: string, field: string | null = null, extra: Partial<Refusal> = {}) =>
  new ActionError(message, status, code, field, { code, field, ...extra });

export const found = <T,>(record: T | undefined, what: string): T => {
  if (!record) throw no(404, 'not_found', `We could not find that ${what}.`);
  return record;
};

export interface Reply {
  data: unknown;
  message: string;
}
export const ok = (data: unknown, message = ''): Reply => ({ data, message });

type Handler<C> = (call: C) => Reply | Promise<Reply>;
export type Route<C> = [method: Method, path: string, run: Handler<C>];

/** The first route that fits, with the parts of the address that vary. */
export const match = <C,>(routes: Array<Route<C>>, method: Method, path: string): { run: Handler<C>; params: Record<string, string> } | null => {
  const parts = path.split('/');
  for (const [verb, pattern, run] of routes) {
    if (verb !== method) continue;
    const wanted = pattern.split('/');
    if (wanted.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const fits = wanted.every((part, i) => {
      if (!part.startsWith(':')) return part === parts[i];
      params[part.slice(1)] = decodeURIComponent(parts[i]);
      return parts[i] !== '';
    });
    if (fits) return { run, params };
  }
  return null;
};

/** A page of a long list. `next` is simply where the following page starts. */
export const page = <T,>(rows: T[], q: URLSearchParams, usual = 50): { rows: T[]; next: string | null } => {
  const from = Number(q.get('next') ?? 0) || 0;
  const limit = Math.min(200, Number(q.get('limit') ?? usual) || usual);
  return { rows: rows.slice(from, from + limit), next: from + limit < rows.length ? String(from + limit) : null };
};

export const holds = (text: string, q: string | null): boolean => text.toLowerCase().includes((q ?? '').trim().toLowerCase());

/** A picture as text, so it can be kept in the browser. */
export const pictureOf = async (body: unknown, limit: number, words: string): Promise<string> => {
  const file = body instanceof FormData ? body.get('file') : null;
  if (!(file instanceof File) || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw no(415, 'wrong_type', 'Use a PNG, JPG or WebP picture.', 'file');
  if (file.size > limit) throw no(413, 'too_large', `Keep the picture under ${words}.`, 'file');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(no(415, 'wrong_type', 'We could not open that picture. Try another one.', 'file'));
    reader.readAsDataURL(file);
  });
};

/** One earlier answer for each key, so pressing twice saves once. */
const answered = new Map<string, Reply>();
export const once = async (call: OrgCall, run: () => Reply): Promise<Reply> => {
  const key = call.headers['Idempotency-Key'];
  const before = key ? answered.get(key) : undefined;
  if (before) return before;
  const reply = run();
  if (key) answered.set(key, reply);
  return reply;
};

export const isLive = (tx: Transaction) => tx.status === 'posted' || tx.status === 'reconciled' || tx.status === 'reversed';
