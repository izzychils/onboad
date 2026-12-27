import type { Member, TenantData } from '../types/workspace';
import { teamVisibility } from './access';
import { day, localDate, money } from './format';
import { invoiceState } from './finance';

export type HitKind =
  | 'Person'
  | 'Team'
  | 'Task'
  | 'Project'
  | 'Goal'
  | 'Message'
  | 'Document'
  | 'Contract'
  | 'Customer'
  | 'Support case'
  | 'Invoice'
  | 'Transaction'
  | 'Table'
  | 'Resource';

export interface Hit {
  id: string;
  kind: HitKind;
  title: string;
  detail: string;
  status?: string;
  unitId?: string;
  ownerId?: string;
  date?: string;
  link: string;
  haystack: string;
}

/**
 * Builds the index from data that has already been scoped to the person, so a
 * restricted record is never in the index at all: no hit, no count, no filter.
 */
export const buildIndex = (view: TenantData, me: Member, paid: Map<string, number>): Hit[] => {
  const hits: Hit[] = [];
  const add = (hit: Omit<Hit, 'haystack'>, extra = '') =>
    hits.push({ ...hit, haystack: `${hit.title} ${hit.detail} ${hit.status ?? ''} ${extra}`.toLowerCase() });
  const person = (id: string) => view.members.find((m) => m.id === id)?.name ?? '';

  view.members.filter((m) => m.status !== 'offboarded').forEach((m) =>
    add({ id: m.id, kind: 'Person', title: m.name, detail: `${m.title}, ${m.department}`, link: `people?open=${m.id}` }, view.org.showContacts ? m.email : '')
  );
  view.teams.forEach((t) => {
    const seen = teamVisibility(t, me);
    add({ id: t.id, kind: 'Team', title: t.name, detail: seen === 'locked' ? 'Private team' : t.purpose, link: 'people/teams' });
  });
  view.tasks.forEach((t) =>
    add({ id: t.id, kind: 'Task', title: t.title, detail: `${person(t.assigneeId)}, due ${day(t.due)}`, status: t.status, unitId: t.unitId, ownerId: t.assigneeId, date: t.due, link: `work/tasks?open=${t.id}` }, t.description)
  );
  view.projects.forEach((p) =>
    add({ id: p.id, kind: 'Project', title: p.name, detail: p.description, status: p.status, unitId: p.unitId, ownerId: p.ownerId, date: p.start, link: `work/projects/${p.id}` }, p.kind)
  );
  view.goals.forEach((g) =>
    add({ id: g.id, kind: 'Goal', title: g.title, detail: `${g.level} goal, ${g.quarter.replace('-', ' ')}`, unitId: g.unitId, ownerId: g.ownerId, date: g.deadline, link: `work/goals?q=${g.quarter}&open=${g.id}` })
  );
  view.messages.filter((m) => !m.deleted).forEach((m) => {
    const room = view.conversations.find((c) => c.id === m.conversationId);
    const files = m.attachments.map((a) => `${a.name} ${a.text ?? ''}`).join(' ');
    const forwarded = m.forwarded?.items.map((i) => (i.redacted ? '' : i.body)).join(' ') ?? '';
    const title = m.body || m.attachments[0]?.name || 'Shared messages';
    add({ id: m.id, kind: 'Message', title, detail: `${person(m.authorId)} in ${room?.kind === 'dm' ? 'a direct message' : room?.name}`, ownerId: m.authorId, date: localDate(m.at), link: `messages/${m.conversationId}?m=${m.id}` }, `${files} ${forwarded}`);
  });
  view.files.filter((f) => !f.trashedAt).forEach((f) => {
    const last = f.versions[f.versions.length - 1];
    add({ id: f.id, kind: 'Document', title: f.title, detail: `${f.format} in ${view.cabinets.find((c) => c.id === f.cabinetId)?.name}`, ownerId: f.ownerId, date: localDate(last.at), link: `documents/${f.cabinetId}?open=${f.id}` }, `${f.tags.join(' ')} ${f.text}`);
  });
  view.contracts.forEach((c) =>
    add({ id: c.id, kind: 'Contract', title: c.title, detail: `${c.counterparty}, ends ${day(c.expiryDate)}`, status: c.status, unitId: c.unitId, ownerId: c.ownerId, date: c.signedDate ?? c.effectiveDate, link: `contracts?open=${c.id}` }, `${c.reference} ${c.type} signed ${c.signedDate ? day(c.signedDate) : ''}`)
  );
  view.customers.forEach((c) =>
    add({ id: c.id, kind: 'Customer', title: c.name, detail: `${c.plan}, ${c.location}`, status: c.stage, unitId: c.unitId, ownerId: c.ownerId, date: c.lastContact, link: `customers/${c.id}` }, `${c.legalName} ${c.tags.join(' ')} ${c.contacts.map((p) => `${p.name} ${p.email}`).join(' ')}`)
  );
  view.tickets.forEach((t) =>
    add({ id: t.id, kind: 'Support case', title: t.title, detail: `${t.number}, ${view.customers.find((c) => c.id === t.customerId)?.name ?? ''}`, status: t.status, unitId: t.unitId, ownerId: t.assigneeId, date: localDate(t.createdAt), link: `support?open=${t.id}` }, t.description)
  );
  view.invoices.forEach((i) => {
    const state = invoiceState(i, paid);
    add({ id: i.id, kind: 'Invoice', title: i.number, detail: `${view.customers.find((c) => c.id === i.customerId)?.name ?? ''}, ${money(state.total, i.currency)}`, status: state.status, unitId: i.unitId, date: i.issueDate, link: `finance/invoices/${i.id}` }, String(state.total / 100));
  });
  view.transactions.forEach((t) =>
    add({ id: t.id, kind: 'Transaction', title: `${t.ref} ${t.counterparty}`, detail: `${money(t.amount, t.currency)}, ${t.memo}`, status: t.status[0].toUpperCase() + t.status.slice(1), unitId: t.splits[0]?.unitId, date: localDate(t.occurredAt), link: `finance/transactions?open=${t.id}` }, `${t.externalRef} ${t.amount / 100} ${t.receiptNo ?? ''}`)
  );
  view.tables.forEach((t) =>
    add({ id: t.id, kind: 'Table', title: t.name, detail: t.description, unitId: t.unitId, link: `tables/${t.id}` }, t.rows.map((r) => Object.values(r.cells).join(' ')).join(' '))
  );
  view.resources.forEach((r) =>
    add({ id: r.id, kind: 'Resource', title: r.title, detail: r.description, status: r.type, date: r.uploadedAt, link: `resources?open=${r.id}` }, r.category)
  );
  return hits;
};

/** Every word must appear. Title matches rank first, then newest. */
export const runSearch = (index: Hit[], query: string): Hit[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const score = (hit: Hit) => {
    const title = hit.title.toLowerCase();
    if (title.startsWith(words[0])) return 3;
    return words.every((w) => title.includes(w)) ? 2 : 1;
  };
  return index
    .filter((hit) => words.every((word) => hit.haystack.includes(word)))
    .sort((a, b) => score(b) - score(a) || (b.date ?? '').localeCompare(a.date ?? ''));
};
