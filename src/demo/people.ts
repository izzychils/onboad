import type { AccessRole, Member, OnboardingPlan, OnboardingTask, Organization, Team, TenantData, Unit } from '../types/workspace';
import type * as Api from '../types/api';
import { onboardingPlan } from '../data/seedPeople';
import { PERMISSION_LABEL, ROLE_LABEL, ROLE_PERMISSIONS, createsCycle, teamVisibility, type Permission } from '../lib/access';
import { addDays, daysBetween, patch, today, uid } from '../lib/format';
import { readMarks, unreadRooms } from '../lib/unread';
import { found, holds, no, ok, page, pictureOf, type OrgCall, type Route } from './kernel';
import { versionOf } from './store';

/* The company, its units and its people. */

const orNull = <T,>(value: T | '' | undefined | null): T | null => (value === '' || value === undefined || value === null ? null : value);

export const memberOut = (c: OrgCall, m: Member): Api.Member => ({
  id: m.id, name: m.name, title: m.title, department: m.department, location: m.location, availability: m.availability, photo: m.photo ?? null, accessRole: m.accessRole, unitIds: m.unitIds, managerId: m.managerId,
  startDate: orNull(m.startDate), status: m.status, version: versionOf(m),
  ...(c.data.org.showContacts || c.can('people.manage') || m.id === c.me.id ? { email: m.email, phone: m.phone } : {}),
});

const unitOut = (u: Unit): Api.Unit => ({ ...u, leadId: orNull(u.leadId), brand: { ...u.brand, logo: u.brand.logo ?? null }, version: versionOf(u) });

const companyOut = (c: OrgCall): Api.CompanySettings => {
  const { org } = c.data;
  return {
    slug: org.id, name: org.name, legalName: org.legalName, baseCurrency: org.baseCurrency, timezone: org.timezone, showContacts: org.showContacts, trialEndsAt: null, closedQuarters: org.closedQuarters, version: versionOf(org),
    ...(c.can('settings.view') || c.can('finance.overview')
      ? { approvalThreshold: org.approvalThreshold, openingDate: org.openingDate, allocation: org.allocation, allocationBasis: org.allocationBasis, sharedUnitId: orNull(org.sharedUnitId) }
      : {}),
  };
};

const person = (c: OrgCall) => {
  const member = found(c.data.members.find((m) => m.id === c.params.id), 'person');
  if (member.status === 'offboarded') throw no(409, 'conflict', `${member.name} has left the company.`);
  return member;
};

const checkUnits = (c: OrgCall, unitIds: 'all' | string[], role: AccessRole) => {
  if (role === 'owner' && unitIds !== 'all') throw no(422, 'invalid', 'Owners work across every unit.', 'unitIds');
  if (unitIds !== 'all' && (unitIds.length === 0 || unitIds.some((id) => !c.data.units.some((u) => u.id === id)))) throw no(422, 'invalid', 'Choose at least one unit from the list, or every unit.', 'unitIds');
  const mine = c.me.unitIds;
  if (mine !== 'all' && (unitIds === 'all' || unitIds.some((id) => !mine.includes(id)))) throw no(403, 'not_allowed', 'You can only give access to units you can see yourself.', 'unitIds');
};

const active = (c: OrgCall, id: string | null | undefined, field: string, words: string) => {
  if (id && !c.data.members.some((m) => m.id === id && m.status === 'active')) throw no(422, 'invalid', words, field);
};

const teamOut = (c: OrgCall, team: Team): Api.Team => {
  const access = teamVisibility(team, c.me) as Api.Team['access'];
  if (access === 'locked') return { id: team.id, name: team.name, privacy: team.privacy, access };
  return { ...team, leadId: orNull(team.leadId), access, version: versionOf(team) };
};

/* -------------------------------------------------------------- onboarding */

const ownsStep = (c: OrgCall, plan: OnboardingPlan, step: OnboardingTask): boolean => {
  const { me } = c;
  if (step.owner === 'HR') return me.accessRole === 'hr' || c.can('people.manage');
  if (step.owner === 'IT') return me.accessRole === 'admin' || me.accessRole === 'owner';
  if (step.owner === 'Manager') return c.data.members.find((m) => m.id === plan.memberId)?.managerId === me.id || c.can('people.manage');
  return plan.memberId === me.id;
};

const stepOut = (c: OrgCall, plan: OnboardingPlan, step: OnboardingTask): Api.OnboardingStep => ({
  ...step, doneAt: step.doneAt ?? null, doneBy: step.doneBy ?? null, canTick: ownsStep(c, plan, step),
});

const plans = (c: OrgCall) => {
  const all = c.can('people.manage') || c.can('work.all');
  return c.data.onboarding.filter((p) => all || p.memberId === c.me.id || c.data.members.find((m) => m.id === p.memberId)?.managerId === c.me.id);
};

const stepOf = (c: OrgCall) => {
  for (const plan of plans(c)) {
    const step = plan.tasks.find((t) => t.id === c.params.id);
    if (step) return { plan, step };
  }
  throw no(404, 'not_found', 'We could not find that step.');
};

/* ------------------------------------------------------------------ routes */

export const companyRoutes: Array<Route<OrgCall>> = [
  ['GET', '/bootstrap', (c) =>
    ok({
      me: { memberId: c.me.id, accessRole: c.me.accessRole, permissions: ROLE_PERMISSIONS[c.me.accessRole] },
      company: companyOut(c),
      units: c.view.units.map(unitOut),
      members: c.data.members.filter((m) => m.status !== 'offboarded').map((m) => memberOut(c, m)),
      announcements: [...c.data.announcements].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 2),
    } satisfies Api.Bootstrap, 'Ready')],

  ['PATCH', '/settings', (c) => {
    c.need('settings.manage', 'Your role cannot change settings.');
    const body = c.fresh<Partial<Organization>>(c.data.org);
    if (body.allocation) {
      c.everyUnit('Only someone who can see every unit can divide shared costs.');
      const total = body.allocation.reduce((n, a) => n + Number(a.pct), 0);
      if (body.allocation.length && total !== 100) throw no(422, 'invalid', `Shared cost shares add up to ${total}%. They must add up to 100%.`, 'allocation');
    }
    if (body.openingDate && body.openingDate !== c.data.org.openingDate) {
      if (body.openingDate > today()) throw no(422, 'invalid', 'The books cannot start in the future.', 'openingDate');
      if (c.data.transactions.length || c.data.invoices.length) throw no(409, 'conflict', 'The books already have entries, so their first day cannot move.', 'openingDate');
    }
    c.save('Changed settings', Object.keys(body).join(', '), (data) => ({ ...data, org: { ...data.org, ...body } }));
    return ok(companyOut(c), 'Settings saved.');
  }],

  ['POST', '/announcements', (c) => {
    c.need('people.manage', 'Your role cannot post announcements.');
    const { title, body } = c.body as { title: string; body: string };
    const made = { id: uid('an'), title: title.trim(), body: body.trim(), by: c.me.id, at: c.now };
    c.save('Posted an announcement', title, (data) => ({ ...data, announcements: [made, ...data.announcements] }));
    return ok(made, 'Announcement posted.');
  }],

  ['POST', '/units', (c) => {
    c.need('settings.manage', 'Your role cannot add units.');
    c.everyUnit('Only someone who can see every unit can add one.');
    const body = c.body as { name: string; invoicePrefix: string; kind?: Unit['kind']; legalEntity?: string; leadId?: string | null };
    const prefix = prefixOf(c, body.invoicePrefix);
    const made: Unit = {
      id: uid('un'), name: body.name.trim(), kind: body.kind ?? 'Department', legalEntity: body.legalEntity ?? '', leadId: body.leadId ?? '', slot: Math.max(0, ...c.data.units.map((u) => u.slot)) + 1, invoicePrefix: prefix,
      brand: { tradingName: body.name.trim(), registeredName: body.legalEntity ?? '', address: '', email: '', phone: '', payTo: '', taxId: '', footer: '' },
    };
    c.save('Added a unit', made.name, (data) => ({ ...data, units: [...data.units, made] }));
    return ok(unitOut(made), 'Unit added.');
  }],

  ['PATCH', '/units/:id', (c) => {
    c.need('settings.manage', 'Your role cannot change branding.');
    const unit = found(c.view.units.find((u) => u.id === c.params.id), 'unit');
    const { brand, ...body } = c.fresh<Partial<Unit>>(unit);
    if (body.invoicePrefix) body.invoicePrefix = prefixOf(c, body.invoicePrefix, unit.id);
    c.save('Changed a unit', unit.name, (data) => ({ ...data, units: patch(data.units, unit.id, { ...body, leadId: body.leadId === undefined ? unit.leadId : body.leadId ?? '', brand: { ...unit.brand, ...brand } }) }));
    return ok(unitOut(found(c.data.units.find((u) => u.id === unit.id), 'unit')), 'Unit saved.');
  }],

  ['PUT', '/units/:id/logo', async (c) => {
    c.need('settings.manage', 'Your role cannot change branding.');
    const unit = found(c.view.units.find((u) => u.id === c.params.id), 'unit');
    const logo = await pictureOf(c.body, 300 * 1024, '300 KB');
    c.save('Changed a logo', unit.name, (data) => ({ ...data, units: patch(data.units, unit.id, { brand: { ...unit.brand, logo } }) }));
    return ok(unitOut(found(c.data.units.find((u) => u.id === unit.id), 'unit')), 'Logo saved.');
  }],
  ['DELETE', '/units/:id/logo', (c) => {
    c.need('settings.manage', 'Your role cannot change branding.');
    const unit = found(c.view.units.find((u) => u.id === c.params.id), 'unit');
    c.save('Removed a logo', unit.name, (data) => ({ ...data, units: patch(data.units, unit.id, { brand: { ...unit.brand, logo: undefined } }) }));
    return ok(unitOut(found(c.data.units.find((u) => u.id === unit.id), 'unit')), 'Logo removed.');
  }],

  ['GET', '/roles', (c) => {
    if (!c.can('settings.view') && !c.can('people.manage')) throw no(403, 'not_allowed', 'Your role cannot do this.');
    return ok({
      permissions: (Object.keys(PERMISSION_LABEL) as Permission[]).map((key) => ({ key, label: PERMISSION_LABEL[key] })),
      roles: (Object.keys(ROLE_LABEL) as AccessRole[]).map((key) => ({ key, name: ROLE_LABEL[key], builtIn: true, permissions: ROLE_PERMISSIONS[key] })),
    } satisfies Api.Roles, 'Roles');
  }],

  ['GET', '/audit', (c) => {
    c.need('audit.view', 'Your role cannot do this.');
    const name = (id: string) => c.data.members.find((m) => m.id === id)?.name ?? '';
    const member = c.q.get('member');
    const all = [...c.data.audit].sort((a, b) => b.at.localeCompare(a.at)).filter((e) => (!member || e.by === member) && holds(`${e.action} ${e.object} ${name(e.by)}`, c.q.get('q')));
    const { rows, next } = page(all, c.q);
    return ok({ events: rows.map((e) => ({ ...e, by: e.by || null, byName: name(e.by) || 'Onboad', recordType: null, recordId: null, ip: '', details: {} })), next } satisfies Api.AuditPage, 'Audit trail');
  }],

  // Chat and the bell come later in the real backend. These answer as it will.
  ['GET', '/alerts', (c) => {
    const rooms = unreadRooms(c.view, c.me.id, c.org, readMarks());
    const alerts = [...c.view.notifications].sort((a, b) => b.at.localeCompare(a.at));
    return ok({ unread: alerts.filter((n) => !n.read).length, unreadMessages: Array.from(rooms.values()).reduce((a, b) => a + b, 0), alerts, next: null }, 'Alerts');
  }],
  ['POST', '/alerts/read', (c) => {
    const { ids = [], all = false } = c.body as { ids?: string[]; all?: boolean };
    const mine = new Set(c.view.notifications.map((n) => n.id));
    c.save('Read notifications', all ? 'All' : String(ids.length), (data) => ({ ...data, notifications: data.notifications.map((n) => ((all || ids.includes(n.id)) && mine.has(n.id) ? { ...n, read: true } : n)) }));
    return ok(null, '');
  }],
];

const prefixOf = (c: OrgCall, text: string, own = ''): string => {
  const prefix = text.trim().toUpperCase();
  if (!/^[A-Z]{2,4}$/.test(prefix)) throw no(422, 'invalid', 'Use two to four letters.', 'invoicePrefix');
  if (c.data.units.some((u) => u.id !== own && u.invoicePrefix === prefix)) throw no(409, 'prefix_taken', `${prefix} is already used by another unit.`, 'invoicePrefix');
  return prefix;
};

export const peopleRoutes: Array<Route<OrgCall>> = [
  ['GET', '/members', (c) => {
    const department = c.q.get('department');
    return ok(
      c.data.members
        .filter((m) => (m.status !== 'offboarded' || c.can('people.manage')) && (!department || m.department === department) && holds(`${m.name} ${m.title} ${m.department} ${m.location}`, c.q.get('q')))
        .map((m) => memberOut(c, m)),
      'People'
    );
  }],

  ['POST', '/members', (c) => {
    c.need('people.manage', 'Your role cannot invite people.');
    const body = c.body as { name: string; email: string; title?: string; department?: string; location?: string; accessRole?: AccessRole; unitIds?: 'all' | string[]; managerId?: string | null; startDate?: string | null; onboardingPlan?: boolean };
    const role = body.accessRole ?? 'staff';
    if (role === 'owner' && c.me.accessRole !== 'owner') throw no(403, 'not_allowed', 'Only an owner can invite an owner.', 'accessRole');
    checkUnits(c, body.unitIds ?? 'all', role);
    active(c, body.managerId, 'managerId', 'Choose a manager from the list.');
    const email = body.email.trim().toLowerCase();
    const old = c.data.members.find((m) => m.email.toLowerCase() === email);
    if (old && old.status !== 'offboarded') throw no(409, 'email_taken', 'Someone with that email is already here.', 'email');
    const member: Member = {
      phone: '', availability: 'Available', ...old, id: old?.id ?? uid('u'), name: body.name.trim(), email, title: body.title ?? '', department: body.department ?? '', location: body.location ?? '', accessRole: role,
      unitIds: body.unitIds ?? 'all', managerId: body.managerId ?? null, startDate: body.startDate ?? '', status: 'invited',
    };
    const plan = body.onboardingPlan === false ? [] : [onboardingPlan(member.id, member.managerId ?? c.me.id, member.startDate || today())];
    c.save('Invited someone', member.name, (data) => ({ ...data, members: old ? patch(data.members, old.id, member) : [...data.members, member], onboarding: [...data.onboarding.filter((p) => p.memberId !== member.id), ...plan] }));
    return ok(memberOut(c, found(c.data.members.find((m) => m.id === member.id), 'person')), `${member.name} is added. The sample site sends no email.`);
  }],

  ['PATCH', '/members/:id', (c) => {
    c.need('people.manage', 'Your role cannot change this.');
    const member = person(c);
    const body = c.fresh<Partial<Member>>(member);
    const shift = body.startDate && member.startDate ? daysBetween(member.startDate, body.startDate) : 0;
    c.save('Changed someone\'s details', member.name, (data) => ({
      ...data,
      members: patch(data.members, member.id, { ...body, startDate: body.startDate === undefined ? member.startDate : body.startDate ?? '' }),
      onboarding: shift ? data.onboarding.map((p) => (p.memberId === member.id ? { ...p, tasks: p.tasks.map((t) => (t.done ? t : { ...t, due: addDays(t.due, shift) })) } : p)) : data.onboarding,
    }));
    return ok(memberOut(c, person(c)), 'Saved.');
  }],

  ['POST', '/members/:id/resend-invite', (c) => {
    c.need('people.manage', 'Your role cannot invite people.');
    const member = person(c);
    if (member.status !== 'invited') throw no(409, 'conflict', `${member.name} has already joined.`);
    return ok(null, 'Sent again. The sample site sends no email.');
  }],

  ['PUT', '/members/:id/role', (c) => {
    c.need('people.manage', 'Your role cannot change roles.');
    const member = person(c);
    const { accessRole } = c.fresh<{ accessRole: AccessRole }>(member);
    if (member.id === c.me.id) throw no(403, 'not_allowed', 'You cannot change your own role. Ask another admin.');
    if ((accessRole === 'owner' || member.accessRole === 'owner') && c.me.accessRole !== 'owner') throw no(403, 'not_allowed', 'Only an owner can make or change an owner.');
    c.save('Changed a role', `${member.name} to ${ROLE_LABEL[accessRole]}`, (data) => ({ ...data, members: patch(data.members, member.id, { accessRole, ...(accessRole === 'owner' ? { unitIds: 'all' as const } : {}) }) }));
    return ok(memberOut(c, person(c)), 'Role changed. It works from their next click.');
  }],

  ['PUT', '/members/:id/manager', (c) => {
    c.need('people.manage', 'Your role cannot change managers.');
    const member = person(c);
    const { managerId } = c.fresh<{ managerId: string | null }>(member);
    active(c, managerId, 'managerId', 'Choose a manager from the list.');
    if (managerId === member.id) throw no(409, 'circle', 'Nobody can manage themselves.', 'managerId');
    if (createsCycle(c.data.members, member.id, managerId)) throw no(409, 'circle', `${c.data.members.find((m) => m.id === managerId)?.name} already reports to ${member.name}, so this would go round in a circle.`, 'managerId');
    c.save('Changed a manager', member.name, (data) => ({ ...data, members: patch(data.members, member.id, { managerId }) }));
    return ok(memberOut(c, person(c)), 'Manager changed.');
  }],

  ['PUT', '/members/:id/units', (c) => {
    c.need('people.manage', 'Your role cannot change access.');
    const member = person(c);
    const { unitIds } = c.fresh<{ unitIds: 'all' | string[] }>(member);
    if (member.id === c.me.id) throw no(403, 'not_allowed', 'You cannot change your own access. Ask another admin.');
    if (member.accessRole === 'owner') throw no(409, 'conflict', 'Owners work across every unit.', 'unitIds');
    checkUnits(c, unitIds, member.accessRole);
    c.save('Changed unit access', member.name, (data) => ({ ...data, members: patch(data.members, member.id, { unitIds }) }));
    return ok(memberOut(c, person(c)), 'Access changed.');
  }],

  ['POST', '/members/:id/offboard', (c) => {
    c.need('people.manage', 'Your role cannot offboard people.');
    const member = person(c);
    const { reason } = c.fresh<{ reason?: string }>(member);
    if (member.id === c.me.id) throw no(403, 'not_allowed', 'You cannot offboard yourself. Ask another admin.');
    if (member.accessRole === 'owner' && c.me.accessRole !== 'owner') throw no(403, 'not_allowed', 'Only an owner can offboard an owner.');
    const { id } = member;
    const heir = member.managerId ?? c.me.id;
    const count = <T,>(list: T[], is: (item: T) => boolean) => list.filter(is).length;
    const { data: d } = c;
    const moved: Api.Offboarded['moved'] = {
      reports: count(d.members, (m) => m.managerId === id && m.status !== 'offboarded'), teams: count(d.teams, (t) => t.leadId === id), units: count(d.units, (u) => u.leadId === id), customers: count(d.customers, (x) => x.ownerId === id),
      projects: count(d.projects, (p) => p.ownerId === id), tasks: count(d.tasks, (t) => t.assigneeId === id && t.status !== 'Done'), goals: count(d.goals, (g) => g.ownerId === id && g.actual === null), budgets: count(d.budgets, (b) => b.ownerId === id),
    };
    const hand = <K extends string>(key: K) => <T extends Record<K, string>>(item: T): T => (item[key] === id ? { ...item, [key]: heir } : item);
    c.save('Offboarded someone', reason ? `${member.name}: ${reason}` : member.name, (data): TenantData => ({
      ...data,
      members: data.members.map((m) => (m.id === id ? { ...m, status: 'offboarded' } : m.managerId === id ? { ...m, managerId: heir } : m)),
      teams: data.teams.map((t) => (t.memberIds.includes(id) || t.leadId === id ? { ...t, leadId: t.leadId === id ? heir : t.leadId, memberIds: Array.from(new Set([...t.memberIds.filter((x) => x !== id), ...(t.leadId === id ? [heir] : [])])) } : t)),
      units: data.units.map(hand('leadId')), customers: data.customers.map(hand('ownerId')), projects: data.projects.map(hand('ownerId')), budgets: data.budgets.map(hand('ownerId')),
      tasks: data.tasks.map((t) => (t.assigneeId === id && t.status !== 'Done' ? { ...t, assigneeId: heir } : t)), goals: data.goals.map((g) => (g.ownerId === id && g.actual === null ? { ...g, ownerId: heir } : g)),
      onboarding: data.onboarding.filter((p) => p.memberId !== id),
    }));
    return ok({ member: memberOut(c, found(c.data.members.find((m) => m.id === id), 'person')), handedTo: heir, moved } satisfies Api.Offboarded, `${member.name} no longer has access.`);
  }],

  ['POST', '/members/:id/recover-second-step', (c) => {
    if (c.me.accessRole !== 'owner') throw no(403, 'not_allowed', 'Only an owner can approve this.');
    throw no(409, 'conflict', `${person(c).name} does not have the second step turned on.`);
  }],

  ['PATCH', '/profile', (c) => {
    const body = c.body as Partial<Member>;
    c.save('Changed their profile', c.me.name, (data) => ({ ...data, members: patch(data.members, c.me.id, body) }));
    return ok(memberOut(c, found(c.data.members.find((m) => m.id === c.me.id), 'person')), 'Saved.');
  }],
  ['PUT', '/profile/photo', async (c) => {
    const photo = await pictureOf(c.body, 5 * 1024 * 1024, '5 MB');
    c.save('Changed their picture', c.me.name, (data) => ({ ...data, members: patch(data.members, c.me.id, { photo }) }));
    return ok(memberOut(c, found(c.data.members.find((m) => m.id === c.me.id), 'person')), 'Picture saved.');
  }],
  ['DELETE', '/profile/photo', (c) => {
    c.save('Removed their picture', c.me.name, (data) => ({ ...data, members: patch(data.members, c.me.id, { photo: null }) }));
    return ok(memberOut(c, found(c.data.members.find((m) => m.id === c.me.id), 'person')), 'Picture removed.');
  }],

  ['GET', '/teams', (c) => ok(c.data.teams.filter((t) => teamVisibility(t, c.me) !== 'hidden').map((t) => teamOut(c, t)).sort((a, b) => a.name.localeCompare(b.name)), 'Teams')],
  ['POST', '/teams', (c) => {
    c.need('people.manage', 'Your role cannot create teams.');
    const body = c.body as Partial<Team> & { name: string; leadId: string };
    active(c, body.leadId, 'leadId', 'Choose a lead from the list.');
    const made: Team = { id: uid('t'), name: body.name.trim(), purpose: body.purpose ?? '', leadId: body.leadId, privacy: body.privacy ?? 'open', incomingShares: body.incomingShares ?? 'allow', memberIds: Array.from(new Set([body.leadId, ...(body.memberIds ?? [])])) };
    c.save('Created a team', made.name, (data) => ({ ...data, teams: [...data.teams, made], conversations: [...data.conversations, { id: uid('c'), kind: 'team', name: made.name, teamId: made.id, memberIds: [] }] }));
    return ok(teamOut(c, made), 'Team created.');
  }],
  ['PATCH', '/teams/:id', (c) => {
    const team = found(c.data.teams.find((t) => t.id === c.params.id && teamVisibility(t, c.me) !== 'hidden'), 'team');
    if (team.leadId !== c.me.id && !c.can('people.manage')) throw no(403, 'not_allowed', 'Only the team\'s lead can change this team.');
    const body = c.fresh<Partial<Team>>(team);
    active(c, body.leadId, 'leadId', 'Choose a lead from the list.');
    const leadId = body.leadId ?? team.leadId;
    c.save('Changed a team', team.name, (data) => ({ ...data, teams: patch(data.teams, team.id, { ...body, memberIds: Array.from(new Set([leadId, ...(body.memberIds ?? team.memberIds)])) }) }));
    return ok(teamOut(c, found(c.data.teams.find((t) => t.id === team.id), 'team')), 'Team saved.');
  }],

  ['GET', '/onboarding', (c) => ok(plans(c).map((p): Api.OnboardingPlan => ({ memberId: p.memberId, buddyId: orNull(p.buddyId), tasks: p.tasks.map((t) => stepOut(c, p, t)) })), 'Onboarding')],
  ['PUT', '/onboarding/tasks/:id/done', (c) => {
    const { plan, step } = stepOf(c);
    if (!ownsStep(c, plan, step)) throw no(403, 'not_allowed', `This step is for ${step.owner === 'New hire' ? 'the new hire' : step.owner}.`);
    const { done } = c.body as { done: boolean };
    const next: OnboardingTask = { ...step, done, doneAt: done ? c.now : undefined, doneBy: done ? c.me.id : undefined };
    c.save(done ? 'Finished an onboarding step' : 'Opened an onboarding step', step.title, (data) => ({ ...data, onboarding: data.onboarding.map((p) => (p.memberId === plan.memberId ? { ...p, tasks: patch(p.tasks, step.id, next) } : p)) }));
    return ok(stepOut(c, plan, next), done ? 'Done.' : 'Open again.');
  }],
  ['POST', '/onboarding/tasks/:id/remind', (c) => {
    if (!c.can('people.manage') && !c.can('work.all')) throw no(403, 'not_allowed', 'Your role cannot send reminders.');
    const { plan, step } = stepOf(c);
    if (step.done) throw no(409, 'conflict', 'This step is already done.');
    const { members } = c.data;
    const hire = members.find((m) => m.id === plan.memberId);
    const by = (role: AccessRole) => members.find((m) => m.accessRole === role && m.status === 'active');
    const to = step.owner === 'HR' ? by('hr') : step.owner === 'IT' ? by('admin') : step.owner === 'Manager' ? members.find((m) => m.id === hire?.managerId) : hire;
    const target = to ?? found(members.find((m) => m.accessRole === 'owner'), 'person');
    if (target.status === 'invited') throw no(409, 'conflict', `${target.name} has not joined yet. Send the invitation again instead.`);
    c.save('Sent a reminder', step.title, (data) => ({ ...data, notifications: [{ id: uid('n'), to: target.id, title: `Reminder: ${step.title}`, body: `${hire?.name ?? 'A new colleague'} is waiting for this step.`, at: c.now, read: false, link: `work/onboarding?who=${plan.memberId}` }, ...data.notifications] }));
    return ok({ to: target.id }, `Reminder sent to ${target.name}.`);
  }],
];
