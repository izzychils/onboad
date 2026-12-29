import type { TenantData } from '../types/workspace';
import type { Company, Me } from '../types/api';
import { ACCOUNTS } from '../data/seedFinance';
import { ROLE_LABEL, ROLE_PERMISSIONS } from '../lib/access';
import { patch, today } from '../lib/format';
import { no, ok, type Call, type Route } from './kernel';
import { DEFAULT_MEMBER, sampleSession, store } from './store';

/* Signing in to the sample site. There are no accounts behind it: any email and
   password work, nothing typed here is kept, and no email is ever sent. */

const nameOf = (memberId: string) => Object.values(store.all()).flatMap((t) => t.members).find((m) => m.id === memberId);

export const signedIn = (): string => {
  const { memberId, out } = sampleSession.get();
  if (out) throw no(401, 'not_signed_in', 'Please sign in.');
  return memberId;
};

const me = (): Me => {
  const id = signedIn();
  const companies = Object.values(store.all()).flatMap((tenant): Company[] => {
    const member = tenant.members.find((m) => m.id === id && m.status === 'active');
    return member
      ? [{ slug: tenant.org.id, name: tenant.org.name, memberId: id, accessRole: member.accessRole, permissions: ROLE_PERMISSIONS[member.accessRole], needsSecondStepSetup: false, trialEndsAt: null }]
      : [];
  });
  const person = nameOf(id);
  return { id, name: person?.name ?? 'You', email: person?.email ?? '', secondStepOn: false, remindSecondStep: false, secondStepImportant: false, companies };
};

/** An empty company: standard accounts, one unit and the person who made it. */
const newCompany = (name: string): TenantData => {
  const all = store.all();
  const base = slugOf(name);
  let slug = base;
  for (let n = 2; all[slug]; n += 1) slug = `${base}-${n}`;
  const person = nameOf(signedIn());
  const brand = { tradingName: name, registeredName: name, address: '', email: '', phone: '', payTo: '', taxId: '', footer: '' };
  const sample = all.mecurixtech;
  return {
    org: { ...sample.org, id: slug, name, legalName: name, openingDate: `${today().slice(0, 4)}-01-01`, closedQuarters: [], allocation: [], allocationBasis: '', sharedUnitId: 'main', version: 1 },
    units: [{ id: 'main', name: 'Company', kind: 'Cost centre', legalEntity: name, leadId: person?.id ?? '', slot: 1, invoicePrefix: name.replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase().padEnd(2, 'X'), brand }],
    members: person ? [{ ...person, accessRole: 'owner', unitIds: 'all', managerId: null, status: 'active', version: 1 }] : [],
    accounts: ACCOUNTS.map(({ opening: _opening, openingRate: _rate, ...account }) => account),
    teams: [], announcements: [], transactions: [], invoices: [], bankImports: [], bankRows: [], budgets: [], expenseRequests: [], recurring: [], compensation: [], payrollRuns: [], projects: [], tasks: [], goals: [],
    reviews: [], customers: [], tickets: [], conversations: [], messages: [], cabinets: [], files: [], contracts: [], tables: [], rules: [], ruleRuns: [], notifications: [], audit: [], onboarding: [], resources: [], savedSearches: [],
  };
};
const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'company';

const NO_CODES = 'Two-factor sign-in needs a real account, so it is off on the sample site.';

const invited = () => {
  for (const tenant of Object.values(store.all())) {
    const member = tenant.members.find((m) => m.status === 'invited');
    if (member) return { tenant, member };
  }
  throw no(409, 'link_expired', 'This invitation has expired or was already used. Ask for a new one.');
};

export const authRoutes: Array<Route<Call>> = [
  ['POST', '/auth/sign-up', ({ body }) => ok({ email: (body as { email: string }).email }, 'Check your email.')],
  ['POST', '/auth/verify-email', () => {
    sampleSession.set({ out: false, memberId: DEFAULT_MEMBER });
    return ok({ company: null }, 'Your email is confirmed.');
  }],
  ['POST', '/auth/resend-confirmation', () => ok(null, 'If that account still needs confirming, a new email is on its way.')],
  ['POST', '/auth/sign-in', () => {
    sampleSession.set({ out: false });
    return ok({ secondStepNeeded: false }, 'Welcome back.');
  }],
  ['POST', '/auth/sign-out', () => {
    sampleSession.set({ out: true });
    return ok(null, 'You are signed out.');
  }],
  ['POST', '/auth/forgot-password', () => ok(null, 'If we know that email, a link is on its way.')],
  ['POST', '/auth/reset-password', () => ok(null, 'Your password is changed. Please sign in.')],
  ['POST', '/auth/second-step', () => { throw no(409, 'conflict', NO_CODES); }],
  ['POST', '/auth/recover-second-step', () => { throw no(409, 'conflict', NO_CODES); }],
  ['GET', '/me', () => ok(me(), 'You')],
  ['PUT', '/me/password', () => ok(null, 'Your password is changed. Other devices are signed out.')],
  ['GET', '/me/sessions', () => ok([{ id: 'this', device: 'This browser', signedInAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), current: true }], 'Devices')],
  ['DELETE', '/me/sessions', () => ok(null, 'Every other device is signed out.')],
  ['DELETE', '/me/sessions/:id', () => ok(null, 'That device is signed out.')],
  ['POST', '/me/second-step', () => { throw no(409, 'conflict', NO_CODES); }],
  ['POST', '/me/second-step/confirm', () => { throw no(409, 'conflict', NO_CODES); }],
  ['POST', '/me/second-step/turn-off', () => { throw no(409, 'conflict', NO_CODES); }],
  ['POST', '/me/second-step/remind-later', () => ok(null, '')],
  ['POST', '/orgs', ({ body }) => {
    const { name } = body as { name: string };
    const made = newCompany(name.trim());
    store.set(made.org.id, made);
    return ok({ slug: made.org.id, name: made.org.name }, `${made.org.name} is ready.`);
  }],
  ['GET', '/invites/:token', () => {
    const { tenant, member } = invited();
    const boss = tenant.members.find((m) => m.id === member.managerId);
    return ok({ company: tenant.org.name, invitedBy: boss?.name ?? 'Your admin', name: member.name, email: member.email, title: member.title, role: ROLE_LABEL[member.accessRole], hasAccount: false }, 'Invitation');
  }],
  ['POST', '/invites/:token/accept', ({ body }) => {
    const { tenant, member } = invited();
    const name = (body as { name?: string }).name?.trim() || member.name;
    store.set(tenant.org.id, { ...tenant, members: patch(tenant.members, member.id, { status: 'active', name }) });
    sampleSession.set({ out: false, memberId: member.id });
    return ok({ company: tenant.org.id }, `Welcome to ${tenant.org.name}.`);
  }],
  // Only on the sample site: look at the company through someone else's eyes.
  ['POST', '/sample-person', ({ body }) => {
    sampleSession.set({ out: false, memberId: (body as { memberId: string }).memberId });
    return ok(null, '');
  }],
  ['POST', '/sample-reset', () => {
    store.reset();
    sampleSession.set({ out: false, memberId: DEFAULT_MEMBER });
    return ok(null, 'The sample data is back to how it started.');
  }],
];
