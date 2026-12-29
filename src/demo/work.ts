import type { Budget, Contact, Customer, Goal, Project, QuarterId, Stage, TaskStatus, TenantData, WorkTask } from '../types/workspace';
import type * as Api from '../types/api';
import { moveTask } from '../lib/actions';
import { budgetProgress, buildLedger, invoiceState, invoiceTotals, paidByInvoice, profitAndLoss } from '../lib/finance';
import { addDays, dateTime, daysBetween, localDate, patch, quarterEnd, quarterLabel, quarterOf, today, uid } from '../lib/format';
import { attainment, outcomeOf, scorecard } from '../lib/goals';
import { approvalsOf } from './approvals';
import { found, holds, no, ok, type OrgCall, type Route } from './kernel';
import { versionOf } from './store';

/* Customers, projects, tasks, goals and the quarterly review. */

const orNull = <T,>(value: T | '' | undefined | null): T | null => (value === '' || value === undefined || value === null ? null : value);
const activeId = (c: OrgCall, id: string | null | undefined, field: string, words: string) => {
  if (id && !c.data.members.some((m) => m.id === id && m.status === 'active')) throw no(422, 'invalid', words, field);
};
const unitCheck = (c: OrgCall, id: string | null | undefined) => {
  if (!c.view.units.some((u) => u.id === id)) throw no(422, 'invalid', 'Choose at least one unit from the list, or every unit.', 'unitId');
};

/* --------------------------------------------------------------- customers */

export const customerOut = (x: Customer): Api.Customer => ({
  id: x.id, name: x.name, legalName: x.legalName, type: x.type === 'Business' ? 'Business' : 'Person', unitId: x.unitId, ownerId: x.ownerId, stage: x.stage, location: x.location, source: x.source, priority: x.priority, tags: x.tags, plan: x.plan,
  quantity: x.quantity, billingPeriod: x.billingPeriod, renewalDate: orNull(x.renewalDate), lastContact: orNull(x.lastContact), nextFollowUp: orNull(x.nextFollowUp), consent: x.consent, lossReason: x.lossReason ?? '', contacts: x.contacts, version: versionOf(x),
});

const cleanName = (s: string) => s.toLowerCase().replace(/\b(ltd|limited|school|college|academy|the)\b/g, '').replace(/[^a-z0-9]/g, '');
const alike = (a: string, b: string) => {
  const [x, y] = [cleanName(a), cleanName(b)];
  return x.length > 2 && (x === y || (x.length > 4 && y.includes(x)) || (y.length > 4 && x.includes(y)));
};

const customer = (c: OrgCall) => {
  c.need('customers.view', 'Your role cannot open customers.');
  return found(c.view.customers.find((x) => x.id === c.params.id), 'customer');
};
const customerNow = (c: OrgCall, id: string) => customerOut(found(c.data.customers.find((x) => x.id === id), 'customer'));

type Dated = 'renewalDate' | 'lastContact' | 'nextFollowUp';
const dates = (body: Partial<Record<Dated, string | null>>) => Object.fromEntries((['renewalDate', 'lastContact', 'nextFollowUp'] as const).filter((k) => k in body).map((k) => [k, body[k] ?? '']));

export const customerRoutes: Array<Route<OrgCall>> = [
  ['GET', '/customers', (c) => {
    c.need('customers.view', 'Your role cannot see customers.');
    const stage = c.q.get('stage');
    return ok(
      c.view.customers
        .filter((x) => (!stage || x.stage === stage) && holds(`${x.name} ${x.legalName} ${x.location} ${x.tags.join(' ')} ${x.contacts.map((p) => `${p.name} ${p.email}`).join(' ')}`, c.q.get('q')))
        .sort((a, b) => a.name.localeCompare(b.name)).map(customerOut),
      'Customers'
    );
  }],
  ['POST', '/customers', (c) => {
    c.need('customers.manage', 'Your role cannot add customers.');
    const body = c.body as Partial<Api.Customer> & { name: string; unitId: string; ownerId: string; contacts: Contact[] };
    unitCheck(c, body.unitId);
    activeId(c, body.ownerId, 'ownerId', 'Choose an owner from the list.');
    if (body.stage === 'Churned') throw no(422, 'invalid', 'Add them first, then say why they left.', 'stage');
    if (!body.contacts?.length) throw no(422, 'invalid', 'Add at least one person you can talk to.', 'contacts');
    const similar = c.view.customers.filter((x) => alike(x.name, body.name)).map(({ id, name }) => ({ id, name }));
    const made: Customer = {
      id: uid('cu'), name: body.name.trim(), legalName: body.legalName?.trim() || body.name.trim(), type: body.type ?? 'Business', unitId: body.unitId, ownerId: body.ownerId, stage: body.stage ?? 'Lead', location: body.location ?? '', source: body.source ?? '',
      priority: body.priority ?? 'Normal', tags: body.tags ?? [], plan: body.plan ?? '', quantity: body.quantity ?? 1, billingPeriod: body.billingPeriod ?? '', renewalDate: body.renewalDate ?? '', lastContact: body.lastContact ?? '', nextFollowUp: body.nextFollowUp ?? '',
      consent: body.consent ?? false, contacts: body.contacts.map((p) => ({ id: uid('ct'), name: p.name, role: p.role ?? '', email: p.email ?? '', phone: p.phone ?? '' })), notes: [],
    };
    c.save('Added a customer', made.name, (data) => ({ ...data, customers: [made, ...data.customers] }));
    return ok({ ...customerOut(made), similar }, 'Customer added.');
  }],
  ['GET', '/customers/:id', (c) => ok(customerOut(customer(c)), 'Customer')],
  ['PATCH', '/customers/:id', (c) => {
    const old = customer(c);
    c.need('customers.manage', 'Your role cannot change customers.');
    const body = c.fresh<Partial<Customer>>(old);
    activeId(c, body.ownerId, 'ownerId', 'Choose an owner from the list.');
    c.save('Edited a customer', old.name, (data) => ({ ...data, customers: patch(data.customers, old.id, { ...body, ...dates(body) }) }));
    return ok(customerNow(c, old.id), 'Saved.');
  }],
  ['POST', '/customers/:id/stage', (c) => {
    const old = customer(c);
    c.need('customers.manage', 'Your role cannot change customers.');
    const { stage, reason = '' } = c.fresh<{ stage: Stage; reason?: string }>(old);
    if (stage === 'Churned' && !reason.trim()) throw no(422, 'invalid', 'Say why they left, so the team can learn from it.', 'reason');
    c.save('Moved a customer', `${old.name} to ${stage}`, (data) => ({ ...data, customers: patch(data.customers, old.id, { stage, lossReason: stage === 'Churned' ? reason.trim() : undefined }) }));
    return ok(customerNow(c, old.id), `Moved to ${stage}.`);
  }],
  ['POST', '/customers/:id/contacts', (c) => {
    const old = customer(c);
    c.need('customers.manage', 'Your role cannot change customers.');
    const body = c.body as Partial<Contact> & { name: string };
    const contact: Contact = { id: uid('ct'), name: body.name.trim(), role: body.role ?? '', email: body.email ?? '', phone: body.phone ?? '' };
    c.save('Added a contact', `${contact.name}, ${old.name}`, (data) => ({ ...data, customers: patch(data.customers, old.id, { contacts: [...old.contacts, contact] }) }));
    return ok(customerNow(c, old.id), 'Contact added.');
  }],
  ['DELETE', '/customers/:id/contacts/:cid', (c) => {
    const old = customer(c);
    c.need('customers.manage', 'Your role cannot change customers.');
    found(old.contacts.find((p) => p.id === c.params.cid), 'contact');
    if (old.contacts.length === 1) throw no(409, 'conflict', 'Keep at least one person you can talk to.');
    c.save('Removed a contact', old.name, (data) => ({ ...data, customers: patch(data.customers, old.id, { contacts: old.contacts.filter((p) => p.id !== c.params.cid) }) }));
    return ok(customerNow(c, old.id), 'Contact removed.');
  }],
  ['GET', '/customers/:id/statement', (c) => {
    c.need('invoice.view', 'Your role cannot see invoices.');
    const old = found(c.view.customers.find((x) => x.id === c.params.id) ?? c.data.customers.find((x) => x.id === c.params.id), 'customer');
    const invoices = c.view.invoices.filter((i) => i.customerId === old.id && i.status === 'issued');
    const steps: Array<Omit<Api.Statement['lines'][number], 'owed'>> = invoices.flatMap((i) => [
      { date: i.issueDate, kind: 'Invoice', ref: i.number, currency: i.currency, amount: invoiceTotals(i).total },
      ...i.creditNotes.map((n) => ({ date: n.date, kind: 'Credit note', ref: n.number, currency: i.currency, amount: -n.amount })),
    ]);
    const ids = new Set(invoices.map((i) => i.id));
    for (const tx of c.data.transactions) {
      if (tx.status !== 'posted' && tx.status !== 'reconciled') continue;
      const part = tx.allocations.filter((a) => ids.has(a.invoiceId)).reduce((n, a) => n + a.amount, 0);
      if (part) steps.push({ date: localDate(tx.occurredAt), kind: tx.kind === 'payment' ? 'Refund' : 'Payment', ref: tx.receiptNo ?? tx.ref, currency: tx.currency, amount: tx.kind === 'payment' ? part : -part });
    }
    const owed = new Map<string, number>();
    const lines = steps.sort((a, b) => a.date.localeCompare(b.date)).map((line) => {
      owed.set(line.currency, (owed.get(line.currency) ?? 0) + line.amount);
      return { ...line, owed: owed.get(line.currency) ?? 0 };
    });
    const sum = (currency: string, kind: string) => Math.abs(lines.filter((l) => l.currency === currency && l.kind === kind).reduce((n, l) => n + l.amount, 0));
    const totals = Array.from(new Set(lines.map((l) => l.currency))).map((currency) => ({
      currency, billed: sum(currency, 'Invoice'), credited: sum(currency, 'Credit note'), received: sum(currency, 'Payment'), refunded: sum(currency, 'Refund'), owed: owed.get(currency) ?? 0,
    }));
    return ok({ customerId: old.id, lines, totals } satisfies Api.Statement, old.name);
  }],
];

/* ---------------------------------------------------------------- projects */

const projectOut = (p: Project): Api.Project => ({
  id: p.id, name: p.name, kind: p.kind, status: p.status, unitId: p.unitId, ownerId: p.ownerId, customerId: p.customerId ?? null, memberIds: p.memberIds, start: p.start, end: p.end, description: p.description, budget: p.budget, version: versionOf(p),
});

const checkProject = (c: OrgCall, p: Project) => {
  activeId(c, p.ownerId, 'ownerId', 'Choose an owner from the list.');
  if (p.end < p.start) throw no(422, 'invalid', 'The end date is before the start date.', 'end');
  if (p.customerId && !c.data.customers.some((x) => x.id === p.customerId)) throw no(422, 'invalid', 'Choose a customer from the list.', 'customerId');
  return { ...p, customerId: p.customerId || undefined, memberIds: Array.from(new Set([p.ownerId, ...p.memberIds])) };
};

export const projectRoutes: Array<Route<OrgCall>> = [
  ['GET', '/projects', (c) => ok([...c.view.projects].sort((a, b) => a.end.localeCompare(b.end)).map(projectOut), 'Projects')],
  ['POST', '/projects', (c) => {
    c.need('work.all', 'Your role cannot create projects.');
    const body = c.body as Partial<Project> & { name: string; unitId: string; ownerId: string; start: string; end: string };
    unitCheck(c, body.unitId);
    const made = checkProject(c, { kind: 'Project', status: 'Planned', memberIds: [], description: '', budget: 0, ...body, id: uid('p') });
    c.save('Created a project', made.name, (data) => ({ ...data, projects: [made, ...data.projects] }));
    return ok(projectOut(made), 'Project created.');
  }],
  ['GET', '/projects/:id', (c) => {
    const project = found(c.view.projects.find((p) => p.id === c.params.id), 'project');
    return ok(projectOut(project), project.name);
  }],
  ['PATCH', '/projects/:id', (c) => {
    const old = found(c.view.projects.find((p) => p.id === c.params.id), 'project');
    c.need('work.all', 'Your role cannot change projects.');
    const next = checkProject(c, { ...old, ...c.fresh<Partial<Project>>(old) });
    c.save('Edited a project', next.name, (data) => ({ ...data, projects: patch(data.projects, old.id, next) }));
    return ok(projectOut(found(c.data.projects.find((p) => p.id === old.id), 'project')), 'Project saved.');
  }],
];

/* ------------------------------------------------------------------- tasks */

const mayEdit = (c: OrgCall, t: WorkTask) => c.can('work.all') || [t.assigneeId, t.createdBy, t.reviewerId].includes(c.me.id);

export const taskOut = (c: OrgCall, t: WorkTask): Api.Task => ({
  id: t.id, title: t.title, description: t.description, status: t.status, priority: t.priority, due: orNull(t.due), late: t.status !== 'Done' && Boolean(t.due) && t.due < today(), completedAt: t.completedAt ?? null,
  estimateHours: t.estimateHours || null, actualHours: t.actualHours || null, projectId: t.projectId ?? null, unitId: t.unitId, assigneeId: orNull(t.assigneeId), reviewerId: t.reviewerId ?? null, goalId: t.goalId ?? null, source: t.source ?? '',
  blockedReason: t.status === 'Blocked' ? t.blockedReason ?? '' : '', dependsOn: t.dependsOn, subtasks: t.subtasks, acceptance: t.acceptance, commentCount: t.comments.length, createdBy: orNull(t.createdBy), createdAt: t.createdAt ?? t.history[0]?.at ?? c.now,
  canEdit: mayEdit(c, t), version: versionOf(t),
});
const taskDetail = (c: OrgCall, id: string): Api.TaskDetail => {
  const t = found(c.view.tasks.find((x) => x.id === id) ?? c.data.tasks.find((x) => x.id === id), 'task');
  return { ...taskOut(c, t), comments: t.comments, history: t.history };
};
const task = (c: OrgCall) => found(c.view.tasks.find((t) => t.id === c.params.id), 'task');
const editable = (c: OrgCall) => {
  const t = task(c);
  if (!mayEdit(c, t)) throw no(403, 'not_allowed', 'Only the people on this task can change it. You can still comment.');
  return t;
};

const circles = (tasks: WorkTask[], id: string, dependsOn: string[]): boolean => {
  const seen = new Set<string>();
  const look = (at: string): boolean => at === id || (!seen.has(at) && (seen.add(at), (tasks.find((t) => t.id === at)?.dependsOn ?? []).some(look)));
  return dependsOn.some(look);
};

type TaskBody = Partial<{
  title: string; description: string; status: TaskStatus; priority: Api.Priority; due: string | null; estimateHours: number | null; actualHours: number | null; projectId: string | null; unitId: string; assigneeId: string | null; reviewerId: string | null;
  goalId: string | null; dependsOn: string[]; subtasks: Array<{ id?: string; title: string }>; acceptance: Array<{ id?: string; title: string }>;
}>;

const applyTask = (c: OrgCall, old: WorkTask, body: TaskBody): WorkTask => {
  const items = (now: WorkTask['subtasks'], next?: Array<{ id?: string; title: string }>) =>
    next?.map((item) => ({ id: item.id ?? uid('ci'), title: item.title, done: now.find((x) => x.id === item.id)?.done ?? false })) ?? now;
  const project = body.projectId ? c.view.projects.find((p) => p.id === body.projectId) : undefined;
  if (body.projectId && !project) throw no(422, 'invalid', 'Choose a project from the list.', 'projectId');
  const next: WorkTask = {
    ...old, title: body.title?.trim() ?? old.title, description: body.description ?? old.description, status: body.status ?? old.status, priority: body.priority ?? old.priority, dependsOn: body.dependsOn ?? old.dependsOn,
    due: body.due === undefined ? old.due : body.due ?? '', estimateHours: body.estimateHours === undefined ? old.estimateHours : body.estimateHours ?? 0, actualHours: body.actualHours === undefined ? old.actualHours : body.actualHours ?? 0,
    projectId: body.projectId === undefined ? old.projectId : body.projectId ?? undefined, unitId: project?.unitId ?? body.unitId ?? old.unitId, assigneeId: body.assigneeId === undefined ? old.assigneeId : body.assigneeId ?? '',
    reviewerId: body.reviewerId === undefined ? old.reviewerId : body.reviewerId ?? undefined, goalId: body.goalId === undefined ? old.goalId : body.goalId ?? undefined, subtasks: items(old.subtasks, body.subtasks), acceptance: items(old.acceptance, body.acceptance),
  };
  if (!c.data.units.some((u) => u.id === next.unitId)) throw no(422, 'invalid', 'Choose a unit or a project.', 'unitId');
  if (body.assigneeId) activeId(c, body.assigneeId, 'assigneeId', 'Choose someone from the list.');
  if (body.reviewerId) activeId(c, body.reviewerId, 'reviewerId', 'Choose someone from the list.');
  if (next.reviewerId && next.reviewerId === next.assigneeId) throw no(422, 'invalid', 'Someone else has to review it.', 'reviewerId');
  if (circles(c.data.tasks, next.id, next.dependsOn)) throw no(422, 'circle', 'These tasks would wait for each other forever.', 'dependsOn');
  return next;
};

/** Says no for the same reasons as the board, with the codes the backend uses. */
const checkMove = (c: OrgCall, t: WorkTask, status: TaskStatus, reason: string) => {
  const first = c.data.tasks.find((other) => t.dependsOn.includes(other.id) && other.status !== 'Done');
  if (first && ['Doing', 'Review', 'Done'].includes(status)) throw no(409, 'waits_for_another', `Finish '${first.title}' first. This task depends on it.`);
  if (status === 'Done' && t.acceptance.some((i) => !i.done)) throw no(409, 'not_done', 'Tick everything under \'Done means\' first.');
  if (status === 'Done' && t.reviewerId && t.reviewerId !== c.me.id && c.me.accessRole !== 'owner') throw no(403, 'needs_reviewer', 'Only the reviewer or an owner can finish this one.');
  if (status === 'Blocked' && !reason) throw no(422, 'reason_needed', 'Say what is blocking it.', 'reason');
  if (t.status === 'Done' && !reason) throw no(422, 'reason_needed', 'Say why it opens again.', 'reason');
};

const tasksFor = (c: OrgCall) => {
  const want = (key: string) => c.q.get(key);
  const since = addDays(today(), -Number(want('finishedDays') ?? 30));
  return c.view.tasks.filter(
    (t) =>
      (t.status !== 'Done' || !t.completedAt || localDate(t.completedAt) >= since) && (!want('status') || t.status === want('status')) && (!want('assignee') || t.assigneeId === want('assignee')) && (!want('project') || t.projectId === want('project')) &&
      (!want('unit') || t.unitId === want('unit')) && (!want('goal') || t.goalId === want('goal')) && holds(`${t.title} ${t.description}`, want('q'))
  );
};

export const taskRoutes: Array<Route<OrgCall>> = [
  ['GET', '/tasks', (c) => ok(tasksFor(c).slice(0, 1000).map((t) => taskOut(c, t)), 'Tasks')],
  ['POST', '/tasks', (c) => {
    const body = c.body as TaskBody & { title: string };
    const made = applyTask(c, {
      id: uid('k'), title: body.title, description: '', unitId: '', assigneeId: '', createdBy: c.me.id, createdAt: c.now, status: 'Ready', priority: 'Normal', due: '', estimateHours: 0, actualHours: 0, dependsOn: [], subtasks: [], acceptance: [], comments: [],
      history: [{ at: c.now, by: c.me.id, text: 'Created' }],
    }, body);
    c.save('Created a task', made.title, (data) => tell({ ...data, tasks: [made, ...data.tasks] }, c, made.assigneeId, `New task: ${made.title}`, `From ${c.me.name}`, `work/tasks?open=${made.id}`));
    return ok(taskDetail(c, made.id), 'Task created.');
  }],
  ['GET', '/tasks/:id', (c) => ok(taskDetail(c, task(c).id), 'Task')],
  ['PATCH', '/tasks/:id', (c) => {
    const old = editable(c);
    const body = c.fresh<TaskBody>(old);
    if (old.status === 'Done' && body.acceptance) throw no(409, 'wrong_status', 'Reopen the task before changing what done means.');
    const next = applyTask(c, old, body);
    c.save('Edited a task', next.title, (data) => ({ ...data, tasks: patch(data.tasks, old.id, { ...next, history: [...old.history, { at: c.now, by: c.me.id, text: 'Edited' }] }) }));
    return ok(taskDetail(c, old.id), 'Saved.');
  }],
  ['POST', '/tasks/:id/move', (c) => {
    const old = editable(c);
    const { status, reason = '' } = c.fresh<{ status: TaskStatus; reason?: string }>(old);
    checkMove(c, old, status, reason.trim());
    c.save('Moved a task', `${old.title} to ${status}`, (data, context) => {
      const next = moveTask(old.id, status, reason.trim())(data, context);
      return status === 'Blocked' ? { ...next, tasks: patch(next.tasks, old.id, { blockedReason: reason.trim() }) } : next;
    });
    return ok(taskDetail(c, old.id), `Moved to ${status}.`);
  }],
  ['PUT', '/tasks/:id/items/:item', (c) => {
    const old = editable(c);
    if (old.status === 'Done') throw no(409, 'wrong_status', 'Reopen the task first.');
    const { done } = c.body as { done: boolean };
    const list = old.subtasks.some((i) => i.id === c.params.item) ? 'subtasks' : 'acceptance';
    const item = found(old[list].find((i) => i.id === c.params.item), 'step');
    c.save('Ticked a step', item.title, (data) => ({ ...data, tasks: patch(data.tasks, old.id, { [list]: patch(old[list], item.id, { done }) }) }));
    return ok(taskDetail(c, old.id), 'Saved.');
  }],
  ['POST', '/tasks/:id/comments', (c) => {
    const old = task(c);
    const body = (c.body as { body: string }).body.trim();
    c.save('Commented on a task', old.title, (data) => tell({ ...data, tasks: patch(data.tasks, old.id, { comments: [...old.comments, { id: uid('kc'), by: c.me.id, at: c.now, body }] }) }, c, old.assigneeId, `Comment on ${old.title}`, body, `work/tasks?open=${old.id}`));
    return ok(taskDetail(c, old.id), 'Comment added.');
  }],

  ['GET', '/home', (c) => {
    const now = today();
    const mine = c.view.tasks.filter((t) => t.assigneeId === c.me.id && t.status !== 'Done').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).map((t) => taskOut(c, t));
    const quarter = quarterOf(now);
    const paid = paidByInvoice(c.data.transactions);
    return ok({
      today: now, late: mine.filter((t) => t.late), dueToday: mine.filter((t) => t.due === now), next: mine.filter((t) => !t.late && t.due !== now).slice(0, 10), waitingForYou: approvalsOf(c).waiting.length,
      goals: c.view.goals.filter((g) => g.ownerId === c.me.id && g.quarter === quarter).map(goalOut), figures: c.can('finance.overview') ? { quarter, ...figuresOf(c, quarter) } : null,
      lateInvoices: c.can('invoice.view') ? c.view.invoices.filter((i) => invoiceState(i, paid).daysLate > 0).length : null,
      followUps: c.view.customers.filter((x) => x.ownerId === c.me.id && x.stage !== 'Churned' && x.nextFollowUp && x.nextFollowUp <= now).sort((a, b) => a.nextFollowUp.localeCompare(b.nextFollowUp)).map((x) => ({ customerId: x.id, name: x.name, day: x.nextFollowUp })),
    } satisfies Api.Home, 'Home');
  }],

  ['GET', '/calendar', (c) => {
    const [from, to, unit] = [c.q.get('from') ?? today(), c.q.get('to') ?? today(), c.q.get('unit')];
    if (daysBetween(from, to) > 100) throw no(422, 'invalid', 'Choose up to 100 days.', 'to');
    const { view } = c;
    const paid = paidByInvoice(c.data.transactions);
    const items: Api.CalendarItem[] = [
      ...view.tasks.filter((t) => t.due).map((t) => ({ kind: 'Task' as const, id: t.id, day: t.due, title: t.title, unitId: t.unitId, link: `work/tasks?open=${t.id}`, status: t.status })),
      ...view.projects.map((p) => ({ kind: 'Project' as const, id: p.id, day: p.end, title: p.name, unitId: p.unitId, link: `work/projects/${p.id}`, status: p.status })),
      ...view.goals.map((g) => ({ kind: 'Goal' as const, id: g.id, day: g.deadline, title: g.title, unitId: orNull(g.unitId), link: `work/goals?open=${g.id}` })),
      ...view.invoices.filter((i) => invoiceState(i, paid).outstanding > 0).map((i) => ({ kind: 'Invoice' as const, id: i.id, day: i.dueDate, title: i.number, unitId: i.unitId, link: `finance/invoices?open=${i.id}` })),
      ...view.customers.filter((x) => x.nextFollowUp && x.stage !== 'Churned').map((x) => ({ kind: 'Follow-up' as const, id: x.id, day: x.nextFollowUp, title: x.name, unitId: x.unitId, link: `customers/${x.id}` })),
      ...view.recurring.flatMap((r) => [
        { kind: 'Expense' as const, id: r.id, day: r.nextDue, title: r.vendor, unitId: r.unitId, link: 'finance/expenses' },
        { kind: 'Cancel by' as const, id: r.id, day: r.cancelBy, title: r.vendor, unitId: r.unitId, link: 'finance/expenses' },
      ]),
    ];
    return ok(items.filter((i) => i.day >= from && i.day <= to && (!unit || i.unitId === unit)).sort((a, b) => a.day.localeCompare(b.day)), 'Calendar');
  }],
];

const tell = (data: TenantData, c: OrgCall, to: string, title: string, body: string, link: string): TenantData =>
  !to || to === c.me.id ? data : { ...data, notifications: [{ id: uid('n'), to, title, body, at: c.now, read: false, link }, ...data.notifications] };

const figuresOf = (c: OrgCall, quarter: QuarterId): Api.Figures => {
  const mine = c.me.unitIds;
  return profitAndLoss(buildLedger(c.data), c.data.accounts, (l) => quarterOf(l.date) === quarter && (mine === 'all' || mine.includes(l.unitId)));
};

/* ------------------------------------------------------------------- goals */

export const goalOut = (g: Goal): Api.Goal => ({
  id: g.id, title: g.title, level: g.level, unitId: orNull(g.unitId), ownerId: g.ownerId, quarter: g.quarter, measure: g.measure, direction: g.direction, baseline: g.baseline, target: g.target, actual: g.actual, threshold: g.threshold, weight: g.weight,
  priority: g.priority, deadline: g.deadline, source: g.source, evidence: g.evidence, comment: g.comment, approvedBy: g.approvedBy ?? null, approvedAt: g.approvedAt ?? null, progress: attainment(g), outcome: outcomeOf(g), version: versionOf(g),
});

const score = (goals: Goal[], asOf?: string): Api.Score => {
  const { outcomes: _outcomes, ...rest } = scorecard(goals, asOf);
  return rest;
};
const scoresOf = (goals: Goal[], asOf?: string): Api.Scores => ({
  all: score(goals, asOf), mustAchieve: score(goals.filter((g) => g.priority === 'Must achieve'), asOf), stretch: score(goals.filter((g) => g.priority === 'Stretch'), asOf),
});

const isFrozen = (data: TenantData, quarter: QuarterId) => data.reviews.some((r) => r.quarter === quarter);
const open = (data: TenantData, quarter: QuarterId) => {
  if (isFrozen(data, quarter)) throw no(409, 'frozen', `The review of ${quarterLabel(quarter)} is frozen, so its goals no longer change.`);
};
const goal = (c: OrgCall) => found(c.data.goals.find((g) => g.id === c.params.id), 'goal');
const goalDetail = (c: OrgCall, id: string): Api.GoalDetail => {
  const g = found(c.data.goals.find((x) => x.id === id), 'goal');
  return { ...goalOut(g), history: g.history, changes: g.changes ?? [] };
};
const manageGoal = (c: OrgCall, unitId: string | null, level: Goal['level']) => {
  c.need('goals.manage', 'Your role cannot set goals.');
  if (!unitId || level === 'Company') {
    if (c.me.unitIds !== 'all') throw no(403, 'not_allowed', 'Only someone who can see every unit can set a goal for the whole company.', 'unitId');
  } else if (c.me.unitIds !== 'all' && !c.me.unitIds.includes(unitId)) throw no(403, 'not_allowed', 'This goal belongs to a unit you do not work with.');
};
const checkGoal = (c: OrgCall, g: Goal) => {
  activeId(c, g.ownerId, 'ownerId', 'Choose an owner from the list.');
  if (g.level !== 'Company' && !g.unitId) throw no(422, 'invalid', 'Choose the unit this goal is for.', 'unitId');
  if (g.target === g.baseline) throw no(422, 'invalid', 'The target must differ from where you start.', 'target');
  if (quarterOf(g.deadline) !== g.quarter) throw no(422, 'invalid', 'The deadline is outside this quarter.', 'deadline');
  return { ...g, direction: g.target > g.baseline ? 'increase' as const : 'decrease' as const };
};

type GoalBody = Partial<Pick<Goal, 'title' | 'level' | 'ownerId' | 'quarter' | 'measure' | 'baseline' | 'target' | 'threshold' | 'weight' | 'priority' | 'deadline' | 'source'>> & { unitId?: string | null };

const reviewOf = (c: OrgCall, quarter: QuarterId): Api.Review => {
  const { data } = c;
  const money = c.can('finance.overview');
  const saved = data.reviews.find((r) => r.quarter === quarter);
  const goals = data.goals.filter((g) => g.quarter === quarter);
  if (saved) {
    const full = saved.full as Api.Review | undefined;
    if (full) return { ...full, figures: money ? full.figures : null, budgets: c.can('budget.view') ? full.budgets : null };
    const asOf = addDays(quarterEnd(quarter), 1);
    return {
      quarter, frozen: true, frozenBy: saved.frozenBy, frozenAt: saved.frozenAt, note: saved.note, scores: scoresOf(goals, asOf), goals: goals.map(goalOut), warnings: [],
      figures: money ? { revenue: saved.revenue, operatingProfit: saved.operatingProfit, operatingMargin: saved.revenue ? saved.operatingProfit / saved.revenue : null } : null, budgets: null,
    };
  }
  const warnings: Api.Review['warnings'] = [];
  const warn = (code: string, words: string, list: Goal[]) => { if (list.length) warnings.push({ code, message: `${words}: ${list.length}.`, goalIds: list.map((g) => g.id) }); };
  warn('no_result', 'Goals with no result', goals.filter((g) => g.actual === null));
  warn('no_evidence', 'Results with no proof', goals.filter((g) => g.actual !== null && g.evidence.length === 0));
  warn('no_comment', 'Missed targets with no explanation', goals.filter((g) => g.actual !== null && attainment(g) < 1 && !g.comment));
  if (quarterEnd(quarter) >= today()) warnings.push({ code: 'not_over', message: `${quarterLabel(quarter)} is not over yet.`, goalIds: [] });
  const figures = figuresOf(c, quarter);
  const ledger = c.can('budget.view') ? buildLedger(data) : [];
  return {
    quarter, frozen: false, frozenBy: null, frozenAt: null, note: '', scores: scoresOf(goals), goals: goals.map(goalOut), warnings,
    figures: money ? { revenue: figures.revenue, operatingProfit: figures.operatingProfit, operatingMargin: figures.operatingMargin } : null,
    budgets: c.can('budget.view')
      ? c.view.budgets.filter((b) => b.quarter === quarter).map((b: Budget) => {
          const { total } = budgetProgress(b, data, ledger);
          return { id: b.id, name: b.name, unitId: b.unitId, approved: total.approved, spent: total.actual, committed: total.committed, left: total.remaining };
        })
      : null,
  };
};

export const goalRoutes: Array<Route<OrgCall>> = [
  ['GET', '/goals', (c) => {
    const quarter = c.q.get('quarter') ?? quarterOf(today());
    const goals = c.data.goals.filter((g) => g.quarter === quarter);
    const frozen = isFrozen(c.data, quarter);
    return ok({ goals: goals.map(goalOut), scores: scoresOf(goals, frozen ? addDays(quarterEnd(quarter), 1) : undefined), frozen } satisfies Api.GoalsPage, `Goals for ${quarterLabel(quarter)}`);
  }],
  ['POST', '/goals', (c) => {
    const body = c.body as GoalBody & { title: string; ownerId: string; quarter: QuarterId; baseline: number; target: number };
    const level = body.level ?? 'Company';
    manageGoal(c, body.unitId ?? null, level);
    open(c.data, body.quarter);
    const made = checkGoal(c, {
      id: uid('g'), quarter: body.quarter, title: body.title.trim(), level, unitId: body.unitId ?? '', ownerId: body.ownerId, measure: body.measure ?? 'number', direction: 'increase', baseline: body.baseline, target: body.target, actual: null,
      threshold: body.threshold ?? 0.6, weight: body.weight ?? 1, priority: body.priority ?? 'Must achieve', deadline: body.deadline ?? quarterEnd(body.quarter), source: body.source ?? '', evidence: [], taskIds: [], comment: '', history: [{ at: c.now, by: c.me.id, text: 'Set' }],
    });
    c.save('Set a goal', made.title, (data) => ({ ...data, goals: [...data.goals, made] }));
    return ok(goalDetail(c, made.id), 'Goal set.');
  }],
  ['GET', '/goals/:id', (c) => ok(goalDetail(c, goal(c).id), 'Goal')],
  ['PATCH', '/goals/:id', (c) => {
    const old = goal(c);
    manageGoal(c, orNull(old.unitId), old.level);
    open(c.data, old.quarter);
    const { reason, ...body } = c.fresh<GoalBody & { reason: string }>(old);
    if (!reason || reason.trim().length < 3) throw no(422, 'reason_needed', 'Say why it changes.', 'reason');
    const next = checkGoal(c, { ...old, ...body, unitId: old.unitId });
    const again = (['baseline', 'target', 'threshold', 'deadline'] as const).some((k) => next[k] !== old[k]);
    const before = { title: old.title, source: old.source, target: old.target, weight: old.weight, ownerId: old.ownerId, baseline: old.baseline, deadline: old.deadline, priority: old.priority, threshold: old.threshold };
    c.save('Changed a goal', old.title, (data) => ({
      ...data,
      goals: patch(data.goals, old.id, { ...next, ...(again ? { approvedBy: undefined, approvedAt: undefined } : {}), changes: [...(old.changes ?? []), { at: c.now, by: c.me.id, reason: reason.trim(), before }], history: [...old.history, { at: c.now, by: c.me.id, text: `Changed: ${reason.trim()}` }] }),
    }));
    return ok(goalDetail(c, old.id), 'Saved.');
  }],
  ['POST', '/goals/:id/approve', (c) => {
    const old = goal(c);
    manageGoal(c, orNull(old.unitId), old.level);
    open(c.data, old.quarter);
    c.fresh(old);
    if (old.approvedAt) throw no(409, 'wrong_status', 'This goal is already approved.');
    if (old.ownerId === c.me.id && c.me.accessRole !== 'owner') throw no(403, 'needs_second_person', 'This is your own goal, so someone else approves it.');
    c.save('Approved a goal', old.title, (data) => ({ ...data, goals: patch(data.goals, old.id, { approvedBy: c.me.id, approvedAt: c.now, history: [...old.history, { at: c.now, by: c.me.id, text: 'Baseline and target approved' }] }) }));
    return ok(goalDetail(c, old.id), 'Approved.');
  }],
  ['POST', '/goals/:id/result', (c) => {
    const old = goal(c);
    if (old.ownerId !== c.me.id) manageGoal(c, orNull(old.unitId), old.level);
    open(c.data, old.quarter);
    const { actual, comment = old.comment, evidence = old.evidence } = c.fresh<{ actual: number | null; comment?: string; evidence?: string[] }>(old);
    c.save('Recorded a result', old.title, (data) => ({ ...data, goals: patch(data.goals, old.id, { actual, comment, evidence, history: [...old.history, { at: c.now, by: c.me.id, text: actual === null ? 'Result taken away' : `Result recorded, ${dateTime(c.now)}` }] }) }));
    return ok(goalDetail(c, old.id), 'Result saved.');
  }],
  ['GET', '/reviews/:quarter', (c) => ok(reviewOf(c, c.params.quarter), `Review of ${quarterLabel(c.params.quarter)}`)],
  ['POST', '/reviews/:quarter/freeze', (c) => {
    c.need('goals.freeze', 'Your role cannot freeze a review.');
    c.everyUnit('Only someone who can see every unit can freeze a review.');
    const { quarter } = c.params;
    open(c.data, quarter);
    if (quarter > quarterOf(today())) throw no(409, 'not_ready', `${quarterLabel(quarter)} has not started yet.`);
    if (!c.data.goals.some((g) => g.quarter === quarter)) throw no(409, 'not_ready', `${quarterLabel(quarter)} has no goals to review.`);
    const { note = '' } = c.body as { note?: string };
    const full: Api.Review = { ...reviewOf(c, quarter), frozen: true, frozenBy: c.me.id, frozenAt: c.now, note };
    const goals = c.data.goals.filter((g) => g.quarter === quarter);
    c.save('Froze a review', quarterLabel(quarter), (data) => ({
      ...data,
      reviews: [...data.reviews, {
        quarter, frozenAt: c.now, frozenBy: c.me.id, committed: full.scores.all.committed, achieved: full.scores.all.achieved, successRate: full.scores.all.successRate ?? 0, weighted: full.scores.all.weighted ?? 0,
        outcomes: goals.map((g) => ({ goalId: g.id, title: g.title, outcome: outcomeOf(g), actual: g.actual, target: g.target })), revenue: full.figures?.revenue ?? 0, operatingProfit: full.figures?.operatingProfit ?? 0, note, full,
      }],
    }));
    return ok(full, `The review of ${quarterLabel(quarter)} is frozen.`);
  }],
];
