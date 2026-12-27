import type {
  AppNotification,
  AuditEvent,
  Cabinet,
  Contract,
  FileDoc,
  Goal,
  GoalMeasure,
  Project,
  Rule,
  SmartTable,
  SupportTicket,
  WorkTask,
} from '../types/workspace';
import { addDays } from '../lib/format';

const N = (naira: number) => Math.round(naira * 100);

/* ---------------------------------------------------------------- projects */

export const PROJECTS: Project[] = [
  { id: 'p-1', name: 'Release 4.8, report cards', kind: 'Project', unitId: 'sp', ownerId: 'u10', memberIds: ['u10', 'u12', 'u1', 'u5'], start: '2026-11-02', end: '2027-01-08', status: 'Active', description: 'Faster report card export and a clearer results page before second term.', budget: N(400000) },
  { id: 'p-2', name: 'Second term campaign', kind: 'Campaign', unitId: 'sp', ownerId: 'u2', memberIds: ['u2', 'u10', 'u3'], start: '2026-12-01', end: '2027-01-29', status: 'Active', description: 'Win 6 new schools before resumption with the report card story.', budget: N(520000) },
  { id: 'p-3', name: 'Host onboarding kit', kind: 'Project', unitId: 'iv', ownerId: 'u5', memberIds: ['u5', 'u2', 'u12'], start: '2026-10-12', end: '2026-12-18', status: 'Active', description: 'Everything a new host needs to publish a first event in a day.', budget: N(180000) },
  { id: 'p-4', name: 'Tenant portal for Terrace Properties', kind: 'Contract', unitId: 'cs', customerId: 'cu13', ownerId: 'u12', memberIds: ['u12', 'u5'], start: '2026-06-10', end: '2027-01-30', status: 'Active', description: 'Rent, repairs and notices in one place for 340 tenants.', budget: N(1200000) },
  { id: 'p-5', name: 'Close the fourth quarter', kind: 'Project', unitId: 'sh', ownerId: 'u7', memberIds: ['u7', 'u8', 'u6', 'u13'], start: '2026-12-15', end: '2027-01-10', status: 'Active', description: 'Reconcile, review goals and lock the numbers.', budget: 0 },
  { id: 'p-6', name: 'Regional schools roadshow', kind: 'Campaign', unitId: 'sp', ownerId: 'u10', memberIds: ['u10', 'u3', 'u2'], start: '2027-01-18', end: '2027-03-12', status: 'Planned', description: 'Six cities, one morning each.', budget: N(900000) },
];

/* ------------------------------------------------------------------- tasks */

type TaskSeed = [
  id: string, title: string, project: string | undefined, unit: string, assignee: string, status: WorkTask['status'], priority: WorkTask['priority'], due: string,
  extra?: Partial<WorkTask>,
];

const check = (prefix: string, items: Array<[string, boolean]>) => items.map(([title, done], i) => ({ id: `${prefix}${i + 1}`, title, done }));

const TASK_SEEDS: TaskSeed[] = [
  ['k1', 'Review report card export at full size', 'p-1', 'sp', 'u5', 'Review', 'High', '2026-12-28', { reviewerId: 'u10', estimateHours: 6, actualHours: 5, acceptance: check('k1a', [['1,000 cards in under a minute', true], ['Names with accents print correctly', true], ['Works on the smallest server', false]]), comments: [{ id: 'kc1', by: 'u12', at: '2026-12-21T09:30:00Z', body: 'Timing is in the engineering thread. Accents checked on three schools.' }] }],
  ['k2', 'Fix uploads when a file name has a comma', 'p-1', 'sp', 'u12', 'Done', 'Urgent', '2026-12-22', { completedAt: '2026-12-22T13:10:00Z', estimateHours: 2, actualHours: 3, source: 'Support case SUP-1042' }],
  ['k3', 'Empty state for the results page', 'p-1', 'sp', 'u1', 'Doing', 'Normal', '2026-12-29', { reviewerId: 'u12', estimateHours: 4, actualHours: 2, subtasks: check('k3s', [['Write the copy', true], ['Build the component', true], ['Check on a small phone', false]]) }],
  ['k4', 'Release 4.8 to all schools', 'p-1', 'sp', 'u12', 'Blocked', 'High', '2027-01-06', { dependsOn: ['k1', 'k3'], estimateHours: 3 }],
  ['k5', 'Write release notes for schools', 'p-1', 'sp', 'u10', 'Backlog', 'Normal', '2027-01-07', { dependsOn: ['k4'], estimateHours: 2 }],
  ['k6', 'Pick the campaign headline', 'p-2', 'sp', 'u2', 'Doing', 'High', '2026-12-28', { reviewerId: 'u10', goalId: 'g4-3' }],
  ['k7', 'Record a two minute results demo', 'p-2', 'sp', 'u2', 'Ready', 'Normal', '2026-12-31', { dependsOn: [] }],
  ['k8', 'Call the 12 schools from the October fair', 'p-2', 'sp', 'u3', 'Doing', 'High', '2026-12-24', { goalId: 'g4-3', subtasks: check('k8s', [['First six', true], ['Last six', false]]) }],
  ['k9', 'Book print for the roadshow', 'p-6', 'sp', 'u2', 'Backlog', 'Low', '2027-01-12'],
  ['k10', 'Host checklist, first draft', 'p-3', 'iv', 'u2', 'Done', 'Normal', '2026-12-04', { completedAt: '2026-12-03T16:00:00Z' }],
  ['k11', 'Test the kit with two new hosts', 'p-3', 'iv', 'u5', 'Doing', 'High', '2026-12-18', { goalId: 'g4-9', comments: [{ id: 'kc2', by: 'u5', at: '2026-12-17T14:00:00Z', body: 'One host done. The second moved to the 29th.' }] }],
  ['k12', 'Payout status on the host page', 'p-3', 'iv', 'u12', 'Ready', 'Normal', '2027-01-05', { estimateHours: 8 }],
  ['k13', 'Move repairs form to production', 'p-4', 'cs', 'u12', 'Doing', 'High', '2026-12-30', { estimateHours: 10, actualHours: 7 }],
  ['k14', 'Walk the client through the portal', 'p-4', 'cs', 'u5', 'Ready', 'Normal', '2027-01-08', { dependsOn: ['k13'] }],
  ['k15', 'Match the last December bank lines', 'p-5', 'sh', 'u7', 'Doing', 'High', '2026-12-30', { goalId: 'g4-16' }],
  ['k16', 'Approve payments above the limit', 'p-5', 'sh', 'u8', 'Ready', 'High', '2026-12-28'],
  ['k17', 'Collect missing receipts', 'p-5', 'sh', 'u13', 'Doing', 'Normal', '2026-12-29'],
  ['k18', 'Write up the churn miss', 'p-5', 'sp', 'u10', 'Ready', 'Normal', '2026-12-29', { goalId: 'g4-4' }],
  ['k19', 'Prepare the quarterly review pack', 'p-5', 'sh', 'u6', 'Ready', 'High', '2026-12-30', { dependsOn: ['k15', 'k18'] }],
  ['k20', 'Call Crestline with the full history', undefined, 'sp', 'u10', 'Ready', 'Urgent', '2026-12-29', { goalId: 'g4-4' }],
  ['k21', 'Renew the support cover rota', undefined, 'sh', 'u9', 'Doing', 'Normal', '2026-12-28'],
  ['k22', 'Reply guide for payout questions', undefined, 'iv', 'u9', 'Backlog', 'Low', '2027-01-15'],
  ['k23', 'Set access reviews for January', undefined, 'sh', 'u13', 'Backlog', 'Normal', '2027-01-09'],
  ['k24', 'Update pay letters for the new year', undefined, 'sh', 'u4', 'Doing', 'High', '2026-12-31'],
  ['k25', 'Plan the January all-hands', undefined, 'sh', 'u6', 'Doing', 'Normal', '2027-01-04'],
  ['k26', 'Read the ledger test plan', undefined, 'sh', 'u11', 'Ready', 'Normal', '2027-01-05'],
];

export const TASKS: WorkTask[] = TASK_SEEDS.map(([id, title, projectId, unitId, assigneeId, status, priority, due, extra]) => ({
  id, title, description: '', projectId, unitId, assigneeId, status, priority, due,
  createdBy: PROJECTS.find((p) => p.id === projectId)?.ownerId ?? 'u13', estimateHours: 4, actualHours: 0, dependsOn: [], subtasks: [], acceptance: [], comments: [],
  history: [{ at: '2026-12-15T09:00:00Z', by: PROJECTS.find((p) => p.id === projectId)?.ownerId ?? 'u13', text: 'Created' }],
  ...extra,
}));

/* ------------------------------------------------------------------- goals */

type GoalSeed = [
  title: string, level: Goal['level'], unit: string, owner: string, measure: GoalMeasure, direction: 'up' | 'down', baseline: number, target: number, actual: number | null,
  weight: number, stretch: 0 | 1, source: string, comment?: string,
];

const GOALS_Q3: GoalSeed[] = [
  ['Keep active schools at 9 or more', 'Company', 'sp', 'u10', 'number', 'up', 8, 9, 9, 8, 0, 'Customer list'],
  ['Onboard three new schools', 'Product', 'sp', 'u10', 'number', 'up', 0, 3, 3, 6, 0, 'Customer list'],
  ['Report card export under 90 seconds', 'Product', 'sp', 'u12', 'number', 'down', 240, 90, 84, 5, 0, 'Release test log'],
  ['First reply inside 4 hours', 'Team', 'sp', 'u9', 'hours', 'down', 9, 4, 3.5, 6, 0, 'Support report'],
  ['Resolve 90% of cases in a week', 'Team', 'sp', 'u9', 'percent', 'up', 74, 90, 93, 5, 0, 'Support report'],
  ['Sell 350 tickets for outside hosts', 'Product', 'iv', 'u5', 'number', 'up', 210, 350, 398, 6, 0, 'Settlement files'],
  ['Pay hosts within 3 working days', 'Product', 'iv', 'u5', 'days', 'down', 6, 3, 3, 5, 0, 'Payout log'],
  ['Two repeat hosts', 'Product', 'iv', 'u5', 'number', 'up', 0, 2, 1, 4, 0, 'Customer list', 'One host moved the date into Q4.'],
  ['Ship the tenant portal design', 'Product', 'cs', 'u12', 'percent', 'up', 0, 100, 100, 6, 0, 'Client sign-off'],
  ['Retainer clients renewed', 'Product', 'cs', 'u5', 'number', 'up', 0, 2, 2, 5, 0, 'Contracts'],
  ['Close the books by day 10', 'Team', 'sh', 'u7', 'days', 'down', 21, 10, 9, 6, 0, 'Close checklist'],
  ['Match 95% of bank lines', 'Team', 'sh', 'u7', 'percent', 'up', 70, 95, 97, 6, 0, 'Reconciliation'],
  ['Every goal has an owner', 'Company', 'sh', 'u6', 'percent', 'up', 60, 100, 100, 4, 0, 'This page'],
  ['Hire one growth marketer', 'Team', 'sh', 'u4', 'number', 'up', 0, 1, 0, 4, 0, 'Hiring tracker', 'Offer declined in the last week. Hired in November.'],
  ['New hires productive in 14 days', 'Team', 'sh', 'u4', 'days', 'down', 24, 14, 13, 4, 0, 'Onboarding report'],
  ['Backups restored in a test', 'Team', 'sh', 'u12', 'number', 'up', 0, 1, 1, 5, 0, 'Restore log'],
  ['Collect 90% of term invoices', 'Company', 'sp', 'u7', 'percent', 'up', 78, 90, 100, 7, 0, 'Collections'],
  ['Publish four customer stories', 'Team', 'sp', 'u10', 'number', 'up', 0, 4, 2, 3, 1, 'Website', 'Two schools asked to wait until results day.'],
  ['Cut hosting cost per school by 10%', 'Product', 'sp', 'u12', 'percent', 'up', 0, 10, 12, 4, 1, 'Hosting bills'],
  ['Staff survey above 8 out of 10', 'Company', 'sh', 'u4', 'number', 'up', 7.4, 8, 8.2, 3, 1, 'Survey'],
];

const GOALS_Q4: GoalSeed[] = [
  ['Grow active schools to 12', 'Company', 'sp', 'u10', 'number', 'up', 6, 12, 9, 8, 0, 'Customer list'],
  ['Collect 95% of first term invoices', 'Company', 'sp', 'u7', 'percent', 'up', 60, 95, 80, 7, 0, 'Collections'],
  ['Book 10 school demos', 'Team', 'sp', 'u3', 'number', 'up', 4, 10, 10, 5, 0, 'Sales diary'],
  ['Lose no schools', 'Product', 'sp', 'u10', 'number', 'down', 2, 0, 1, 6, 0, 'Customer list', 'Maple Court left in September.'],
  ['Report card export under 60 seconds', 'Product', 'sp', 'u12', 'number', 'down', 84, 60, 38, 5, 0, 'Release test log'],
  ['First reply inside 3 hours', 'Team', 'sp', 'u9', 'hours', 'down', 3.5, 3, 2.4, 5, 0, 'Support report'],
  ['Resolve 95% of cases in a week', 'Team', 'sp', 'u9', 'percent', 'up', 80, 95, 91, 5, 0, 'Support report'],
  ['Sell 600 tickets for outside hosts', 'Product', 'iv', 'u5', 'number', 'up', 398, 600, 624, 6, 0, 'Settlement files'],
  ['Sign four new hosts', 'Product', 'iv', 'u5', 'number', 'up', 0, 4, 4, 6, 0, 'Customer list'],
  ['Three repeat hosts', 'Product', 'iv', 'u5', 'number', 'up', 1, 3, 2, 4, 0, 'Customer list'],
  ['Run our own host summit at a profit', 'Product', 'iv', 'u5', 'money', 'up', 0, N(150000), N(190000), 5, 0, 'Activity profit'],
  ['Launch the tenant portal', 'Product', 'cs', 'u12', 'percent', 'up', 40, 100, 82, 7, 0, 'Milestones'],
  ['One more retainer client', 'Product', 'cs', 'u5', 'number', 'up', 2, 3, null, 4, 0, 'Contracts'],
  ['Payroll paid on the 27th, every month', 'Team', 'sh', 'u4', 'number', 'up', 0, 3, 2, 4, 0, 'Payroll'],
  ['Hire a growth marketer', 'Team', 'sh', 'u4', 'number', 'up', 0, 1, 1, 4, 0, 'Hiring tracker'],
  ['Match 95% of bank lines', 'Team', 'sh', 'u7', 'percent', 'up', 70, 95, 93, 6, 0, 'Reconciliation'],
  ['Move every team into Onboad', 'Company', 'sh', 'u6', 'percent', 'up', 0, 100, 85, 7, 0, 'Weekly active list'],
  ['Zero access mistakes', 'Company', 'sh', 'u13', 'number', 'down', 3, 0, 0, 6, 0, 'Audit trail'],
  ['Publish four customer stories', 'Team', 'sp', 'u2', 'number', 'up', 2, 4, 3, 3, 1, 'Website'],
  ['Staff survey above 8.5 out of 10', 'Company', 'sh', 'u4', 'number', 'up', 8.2, 8.5, null, 3, 1, 'Survey'],
];

const makeGoals = (quarter: string, prefix: string, seeds: GoalSeed[], deadline: string): Goal[] =>
  seeds.map(([title, level, unitId, ownerId, measure, direction, baseline, target, actual, weight, stretch, source, comment], i) => ({
    id: `${prefix}-${i + 1}`, quarter, title, level, unitId, ownerId, measure, direction: direction === 'up' ? 'increase' : 'decrease', baseline, target, actual,
    threshold: 0.6, weight, priority: stretch ? 'Stretch' : 'Must achieve', deadline, source, evidence: actual === null ? [] : [`${source}, latest export`],
    taskIds: TASKS.filter((t) => t.goalId === `${prefix}-${i + 1}`).map((t) => t.id), comment: comment ?? '',
    history: [{ at: `${deadline.slice(0, 4)}-${prefix === 'g3' ? '06-29' : '09-28'}T10:00:00Z`, by: 'u6', text: 'Baseline and target approved' }],
  }));

export const GOALS: Goal[] = [
  ...makeGoals('2026-Q3', 'g3', GOALS_Q3, '2026-09-30'),
  ...makeGoals('2026-Q4', 'g4', GOALS_Q4, '2026-12-31'),
];

/* ----------------------------------------------------------------- support */

type TicketSeed = [
  no: number, title: string, customer: string, unit: string, severity: SupportTicket['severity'], priority: SupportTicket['priority'], category: string, assignee: string,
  status: SupportTicket['status'], created: string, replyAfterHours: number | null, resolvedAfterHours: number | null, sla: string, description: string,
];

const TICKET_SEEDS: TicketSeed[] = [
  [1042, 'Upload fails for result sheets', 'cu1', 'sp', 'Critical', 'Urgent', 'Results', 'u12', 'Resolved', '2026-12-22T07:10:00Z', 0.4, 7, '2026-12-22', 'Spreadsheet upload stops at 0% with no message.'],
  [1043, 'Same upload error as Cedarbrook', 'cu2', 'sp', 'Critical', 'Urgent', 'Results', 'u9', 'Waiting on customer', '2026-12-22T07:25:00Z', 0.3, null, '2026-12-28', 'Teachers cannot publish results.'],
  [1041, 'Parent cannot reset a password', 'cu3', 'sp', 'Minor', 'Normal', 'Accounts', 'u9', 'In progress', '2026-12-21T12:00:00Z', 1.5, null, '2026-12-28', 'Reset email never arrives.'],
  [1040, 'Slow login on Monday mornings', 'cu5', 'sp', 'Major', 'High', 'Performance', 'u12', 'In progress', '2026-12-18T08:00:00Z', 2, null, '2026-12-26', 'Every Monday between 7:30 and 8:00.'],
  [1039, 'Host asks when the payout lands', 'cu15', 'iv', 'Major', 'High', 'Payouts', 'u9', 'Triaged', '2026-12-17T10:30:00Z', 1, null, '2026-12-29', 'Community Demo Day settled on 1 December.'],
  [1038, 'Wrong logo on an invoice', 'cu6', 'sp', 'Minor', 'Low', 'Billing', 'u9', 'Closed', '2026-12-10T09:00:00Z', 3, 26, '2026-12-14', 'Old logo still prints.'],
  [1037, 'Add a second bursar account', 'cu2', 'sp', 'Minor', 'Normal', 'Accounts', 'u9', 'Closed', '2026-12-08T11:00:00Z', 1, 4, '2026-12-11', ''],
  [1036, 'Ticket scanner needs signal', 'cu14', 'iv', 'Major', 'High', 'Check-in', 'u12', 'New', '2026-12-26T18:20:00Z', null, null, '2026-12-28', 'Scanner stops when the venue network drops.'],
  [1035, 'Export tenants to a spreadsheet', 'cu13', 'cs', 'Minor', 'Normal', 'Requests', 'u12', 'Triaged', '2026-12-15T13:00:00Z', 5, null, '2027-01-05', ''],
  [1034, 'Report card shows last term', 'cu5', 'sp', 'Major', 'High', 'Results', 'u12', 'Closed', '2026-11-30T09:00:00Z', 2, 30, '2026-12-02', ''],
];

const plus = (iso: string, hours: number) => new Date(new Date(iso).getTime() + hours * 3600000).toISOString();

export const TICKETS: SupportTicket[] = TICKET_SEEDS.map(([no, title, customerId, unitId, severity, priority, category, assigneeId, status, createdAt, reply, resolved, sla, description]) => ({
  id: `s${no}`, number: `SUP-${no}`, title, description, customerId, unitId, severity, priority, category, assigneeId, status, createdAt, slaDue: `${sla}T17:00:00Z`,
  firstResponseAt: reply === null ? undefined : plus(createdAt, reply), resolvedAt: resolved === null ? undefined : plus(createdAt, resolved), taskId: no === 1042 ? 'k2' : undefined,
  thread: [
    { id: `s${no}-1`, by: assigneeId, at: createdAt, kind: 'system' as const, body: 'Case opened from a phone call' },
    ...(reply === null ? [] : [{ id: `s${no}-2`, by: assigneeId, at: plus(createdAt, reply), kind: 'customer' as const, body: 'Thank you for telling us. We are looking at it now and will update you today.' }]),
    ...(no === 1042 ? [{ id: 's1042-3', by: 'u12', at: '2026-12-22T08:15:00Z', kind: 'internal' as const, body: 'File names with a comma break the parser. Fix is small.' }] : []),
  ],
}));

/* --------------------------------------------------------------- documents */

export const CABINETS: Cabinet[] = [
  { id: 'cab-co', name: 'Company', parentId: null, access: 'company', roles: [], memberIds: [] },
  { id: 'cab-pol', name: 'Policies', parentId: 'cab-co', access: 'company', roles: [], memberIds: [] },
  { id: 'cab-brand', name: 'Brand and press', parentId: 'cab-co', access: 'company', roles: [], memberIds: [] },
  { id: 'cab-sp', name: 'SchoolPaddi', parentId: null, unitId: 'sp', access: 'company', roles: [], memberIds: [] },
  { id: 'cab-iv', name: 'Iventverse', parentId: null, unitId: 'iv', access: 'company', roles: [], memberIds: [] },
  { id: 'cab-fin', name: 'Finance', parentId: null, access: 'restricted', roles: ['owner', 'finance_admin', 'finance_reviewer', 'auditor'], memberIds: [] },
  { id: 'cab-finq', name: 'Quarter close', parentId: 'cab-fin', access: 'restricted', roles: ['owner', 'finance_admin', 'finance_reviewer', 'auditor'], memberIds: [] },
  { id: 'cab-ppl', name: 'People records', parentId: null, access: 'restricted', roles: ['owner', 'hr'], memberIds: [] },
  { id: 'cab-con', name: 'Signed contracts', parentId: null, access: 'restricted', roles: ['owner', 'admin', 'hr', 'finance_admin', 'finance_reviewer', 'auditor'], memberIds: ['u10', 'u5'] },
];

type FileSeed = [id: string, cabinet: string, title: string, format: FileDoc['format'], owner: string, at: string, kb: number, tags: string[], text: string, versions?: number, linked?: FileDoc['linked']];

const FILE_SEEDS: FileSeed[] = [
  ['f1', 'cab-pol', 'Expense policy', 'PDF', 'u7', '2026-04-08', 240, ['policy', 'finance'], 'limits receipts approval transport per diem', 3],
  ['f2', 'cab-pol', 'Data protection policy', 'PDF', 'u13', '2026-03-02', 410, ['policy', 'privacy'], 'personal data retention consent children', 2],
  ['f3', 'cab-pol', 'Remote work guide', 'DOCX', 'u4', '2026-05-19', 96, ['policy'], 'hours equipment allowance'],
  ['f4', 'cab-brand', 'Logo pack', 'PNG', 'u2', '2026-11-20', 5200, ['brand'], 'logo colours spacing'],
  ['f5', 'cab-brand', 'Company profile', 'PPTX', 'u6', '2026-10-02', 8100, ['brand', 'sales'], 'mission customers numbers', 4],
  ['f6', 'cab-sp', 'School price list', 'XLSX', 'u10', '2026-08-28', 64, ['pricing'], 'per student per term discount', 5],
  ['f7', 'cab-sp', 'Demo script', 'DOCX', 'u3', '2026-12-02', 72, ['sales'], 'report cards attendance fees', 2],
  ['f8', 'cab-sp', 'Results day checklist', 'PDF', 'u9', '2026-12-10', 130, ['support'], 'publish results parents message'],
  ['f9', 'cab-iv', 'Host handbook', 'PDF', 'u5', '2026-12-04', 1900, ['hosts'], 'tiers payout check-in refund', 2],
  ['f10', 'cab-iv', 'Summit photos', 'MP4', 'u2', '2026-12-07', 148000, ['event'], 'host summit'],
  ['f11', 'cab-fin', 'Chart of accounts', 'XLSX', 'u7', '2026-01-10', 58, ['ledger'], 'revenue liability expense codes', 2],
  ['f12', 'cab-fin', 'Revenue recognition memo', 'PDF', 'u8', '2026-02-16', 180, ['policy', 'ledger'], 'term subscriptions monthly deferred'],
  ['f13', 'cab-finq', 'Third quarter review pack', 'PDF', 'u7', '2026-10-09', 2400, ['review'], 'success rate revenue misses'],
  ['f14', 'cab-finq', 'December close checklist', 'XLSX', 'u7', '2026-12-23', 48, ['close'], 'reconciliation payroll accruals'],
  ['f15', 'cab-ppl', 'Pay bands 2026', 'XLSX', 'u4', '2026-01-05', 44, ['pay'], 'salary bands review'],
  ['f16', 'cab-ppl', 'Offer letter template', 'DOCX', 'u4', '2026-09-14', 38, ['hiring'], 'start date probation'],
  ['f17', 'cab-con', 'Terrace Properties agreement, signed', 'PDF', 'u5', '2026-06-08', 860, ['signed'], 'milestones portal maintenance', 1, [{ kind: 'contract', id: 'ct3' }, { kind: 'customer', id: 'cu13' }]],
  ['f18', 'cab-con', 'Harbour View agreement, signed', 'PDF', 'u10', '2026-01-09', 640, ['signed'], 'students term renewal', 1, [{ kind: 'contract', id: 'ct1' }, { kind: 'customer', id: 'cu2' }]],
  ['f19', 'cab-con', 'Cloudbase hosting terms, signed', 'PDF', 'u13', '2026-01-04', 510, ['signed', 'supplier'], 'uptime notice period', 1, [{ kind: 'contract', id: 'ct5' }]],
];

export const FILES: FileDoc[] = FILE_SEEDS.map(([id, cabinetId, title, format, ownerId, at, kb, tags, text, count = 1, linked = []]) => ({
  id, cabinetId, title, format, ownerId, tags, text, linked,
  versions: Array.from({ length: count }, (_, i) => ({
    version: i + 1, at: `${addDays(at, -(count - 1 - i) * 21)}T10:00:00Z`, by: ownerId, size: Math.round(kb * 1024 * (0.9 + (0.1 * (i + 1)) / count)), note: i === 0 ? 'First version' : i === count - 1 ? 'Latest edits' : 'Review comments added',
  })),
}));

type ContractSeed = [id: string, ref: string, title: string, type: Contract['type'], party: string, unit: string, owner: string, status: Contract['status'], signed: string | undefined, from: string, to: string, naira: number, extra?: Partial<Contract>];

const CONTRACT_SEEDS: ContractSeed[] = [
  ['ct1', 'CT-2026-001', 'SchoolPaddi service agreement', 'Customer', 'Harbour View College', 'sp', 'u10', 'Active', '2026-01-09', '2026-01-12', '2027-01-18', 5124000, { customerId: 'cu2', fileId: 'f18' }],
  ['ct2', 'CT-2026-007', 'SchoolPaddi service agreement', 'Customer', 'Crestline International', 'sp', 'u10', 'Active', '2026-01-10', '2026-01-12', '2026-12-31', 4320000, { customerId: 'cu5' }],
  ['ct3', 'CT-2026-014', 'Tenant portal build', 'Customer', 'Terrace Properties', 'cs', 'u5', 'Active', '2026-06-08', '2026-06-10', '2027-03-31', 4800000, {
    customerId: 'cu13', fileId: 'f17',
    milestones: [{ label: 'Discovery and design', amount: N(1400000), due: '2026-07-01' }, { label: 'First build', amount: N(1800000), due: '2026-10-06' }, { label: 'Launch', amount: N(1600000), due: '2026-12-31' }],
  }],
  ['ct4', 'CT-2026-019', 'Support retainer', 'Customer', 'Swiftline Haulage', 'cs', 'u5', 'Active', '2026-01-02', '2026-01-01', '2027-01-14', 5400000, { customerId: 'cu11' }],
  ['ct5', 'CT-2026-003', 'Hosting terms', 'Supplier', 'Cloudbase Hosting', 'sh', 'u13', 'Active', '2026-01-04', '2026-01-05', '2027-01-04', 3360000, { fileId: 'f19' }],
  ['ct6', 'CT-2026-022', 'Host terms', 'Partner', 'Pulse Night Events', 'iv', 'u5', 'Active', '2026-07-18', '2026-07-20', '2027-07-19', 0, { customerId: 'cu14' }],
  ['ct7', 'CT-2026-031', 'Host terms', 'Partner', 'Lagoon Jazz Series', 'iv', 'u5', 'Awaiting signatures', undefined, '2027-01-04', '2028-01-03', 0, { customerId: 'cu20' }],
  ['ct8', 'CT-2026-032', 'SchoolPaddi service agreement', 'Customer', 'Willowbank School', 'sp', 'u3', 'Under review', undefined, '2027-01-11', '2027-12-31', 3192000, { customerId: 'cu17' }],
  ['ct9', 'CT-2026-027', 'Employment agreement', 'Employee', 'Sarah Chen', 'sh', 'u4', 'Active', '2026-11-25', '2026-12-07', '2028-12-06', 2640000, { memberId: 'u1' }],
  ['ct10', 'CT-2026-028', 'Employment agreement', 'Employee', 'Lisa Wang', 'sh', 'u4', 'Active', '2026-12-01', '2026-12-14', '2028-12-13', 1800000, { memberId: 'u3' }],
];

export const CONTRACTS: Contract[] = CONTRACT_SEEDS.map(([id, reference, title, type, counterparty, unitId, ownerId, status, signedDate, effectiveDate, expiryDate, naira, extra]) => ({
  id, reference, title, type, counterparty, unitId, ownerId, status, signedDate, effectiveDate, expiryDate, value: N(naira), currency: 'NGN',
  signatories: [{ name: 'Ifeoma Nwosu', signedOn: signedDate ?? (status === 'Awaiting signatures' ? '2026-12-20' : undefined) }, { name: counterparty, signedOn: signedDate }],
  milestones: [], signingConfirmedBy: signedDate ? ownerId : undefined, versions: [{ at: `${signedDate ?? '2026-12-18'}T09:00:00Z`, by: ownerId, text: signedDate ? 'Signed copy filed' : 'First draft shared' }],
  ...extra,
}));

/* ------------------------------------------------------------ smart tables */

export const TABLES: SmartTable[] = [
  {
    id: 'tb1', name: 'Roadshow planning', description: 'Cities, venues and cost per head.', unitId: 'sp',
    columns: [
      { id: 'c1', name: 'City', type: 'text' },
      { id: 'c2', name: 'Host school', type: 'customer' },
      { id: 'c3', name: 'Date', type: 'date' },
      { id: 'c4', name: 'Status', type: 'dropdown', options: ['Idea', 'Asked', 'Booked'] },
      { id: 'c5', name: 'Guests', type: 'number' },
      { id: 'c6', name: 'Venue cost', type: 'currency', highlightOver: N(150000) },
      { id: 'c7', name: 'Cost per guest', type: 'formula', formula: 'ROUND({Venue cost} / {Guests}, 0)' },
      { id: 'c8', name: 'Lead', type: 'person' },
      { id: 'c9', name: 'Confirmed', type: 'checkbox' },
    ],
    rows: (
      [
        ['Lagos', 'cu1', '2027-01-18', 'Booked', 60, 120000, 'u10', true],
        ['Ibadan', 'cu3', '2027-01-27', 'Booked', 45, 90000, 'u3', true],
        ['Abuja', 'cu5', '2027-02-09', 'Asked', 70, 210000, 'u10', false],
        ['Enugu', 'cu7', '2027-02-18', 'Asked', 40, 85000, 'u2', false],
        ['Kaduna', 'cu8', '2027-03-02', 'Idea', 50, 100000, 'u3', false],
        ['Benin City', 'cu9', '2027-03-11', 'Idea', 40, 95000, 'u2', false],
      ] as Array<[string, string, string, string, number, number, string, boolean]>
    ).map(([city, school, date, status, guests, cost, lead, ok], i) => ({ id: `tb1r${i + 1}`, cells: { c1: city, c2: school, c3: date, c4: status, c5: guests, c6: N(cost), c8: lead, c9: ok } })),
    views: [{ id: 'v1', name: 'By status', groupBy: 'c4' }, { id: 'v2', name: 'Biggest venues', sortBy: 'c6', desc: true }],
    history: [{ at: '2026-12-12T10:00:00Z', by: 'u10', text: 'Table created' }],
  },
  {
    id: 'tb2', name: 'Equipment register', description: 'Who has what, and what needs replacing.', unitId: 'sh',
    columns: [
      { id: 'c1', name: 'Item', type: 'text' },
      { id: 'c2', name: 'Holder', type: 'person' },
      { id: 'c3', name: 'Bought', type: 'date' },
      { id: 'c4', name: 'Cost', type: 'currency' },
      { id: 'c5', name: 'Years to keep', type: 'number' },
      { id: 'c6', name: 'Cost per year', type: 'formula', formula: 'ROUND({Cost} / {Years to keep}, 0)' },
      { id: 'c7', name: 'Condition', type: 'dropdown', options: ['Good', 'Worn', 'Replace'] },
    ],
    rows: (
      [
        ['Laptop, 14 inch', 'u1', '2026-09-04', 340000, 4, 'Good'],
        ['Laptop, 14 inch', 'u2', '2026-09-04', 340000, 4, 'Good'],
        ['Laptop, 15 inch', 'u12', '2023-09-10', 410000, 4, 'Worn'],
        ['Projector', 'u3', '2022-02-20', 160000, 4, 'Replace'],
        ['Camera', 'u2', '2024-05-02', 285000, 5, 'Good'],
      ] as Array<[string, string, string, number, number, string]>
    ).map(([item, holder, date, cost, years, state], i) => ({ id: `tb2r${i + 1}`, cells: { c1: item, c2: holder, c3: date, c4: N(cost), c5: years, c7: state } })),
    views: [{ id: 'v1', name: 'Needs replacing', filter: 'Replace' }],
    history: [{ at: '2026-10-02T10:00:00Z', by: 'u13', text: 'Table created' }],
  },
];

/* ---------------------------------------------------- rules, notices, audit */

export const RULES: Rule[] = [
  { id: 'ru1', name: 'Chase overdue invoices', trigger: 'invoice_overdue', value: 7, unitId: 'all', action: 'notify_owner', enabled: true, ownerId: 'u7', version: 2 },
  { id: 'ru2', name: 'Nudge overdue tasks', trigger: 'task_overdue', value: 1, unitId: 'all', action: 'notify_owner', enabled: true, ownerId: 'u13', version: 1 },
  { id: 'ru3', name: 'Prepare renewals', trigger: 'renewal_upcoming', value: 30, unitId: 'sp', action: 'create_task', enabled: true, ownerId: 'u10', version: 1 },
  { id: 'ru4', name: 'Contracts about to end', trigger: 'contract_expiring', value: 30, unitId: 'all', action: 'notify_owner', enabled: true, ownerId: 'u13', version: 1 },
  { id: 'ru5', name: 'Support replies due', trigger: 'sla_at_risk', value: 1, unitId: 'all', action: 'notify_owner', enabled: true, ownerId: 'u9', version: 3 },
  { id: 'ru6', name: 'Budget nearly spent', trigger: 'budget_threshold', value: 90, unitId: 'all', action: 'notify_owner', enabled: false, ownerId: 'u7', version: 1 },
  { id: 'ru7', name: 'Bank lines left unmatched', trigger: 'bank_unmatched', value: 5, unitId: 'all', action: 'create_task', enabled: false, ownerId: 'u7', version: 1 },
];

export const NOTIFICATIONS: AppNotification[] = [
  { id: 'nt1', to: 'u6', title: 'A payment above the limit needs approval', body: 'Yearly server renewal, submitted by Halima Sani', at: '2026-12-23T11:05:00Z', read: false, link: 'home/approvals' },
  { id: 'nt2', to: 'u6', title: 'Crestline International contract ends 31 Dec', body: 'CT-2026-007', at: '2026-12-24T07:00:00Z', read: false, link: 'contracts?open=ct2', ruleId: 'ru4' },
  { id: 'nt3', to: 'u6', title: 'Fourth quarter review is on the 30th', body: 'Two goals still have no result recorded', at: '2026-12-26T08:00:00Z', read: false, link: 'work/review' },
  { id: 'nt4', to: 'u8', title: 'December payroll is ready for you', body: 'Submitted by David Kim', at: '2026-12-23T12:00:00Z', read: false, link: 'finance/payroll' },
  { id: 'nt5', to: 'u7', title: 'Bank lines left unmatched', body: 'Seven lines on the operating account', at: '2026-12-24T07:00:00Z', read: false, link: 'finance/reconciliation' },
  { id: 'nt6', to: 'u1', title: 'Security training was due', body: 'It takes about 20 minutes', at: '2026-12-14T08:00:00Z', read: false, link: 'work/onboarding' },
  { id: 'nt7', to: 'u10', title: 'Crestline renews soon and is at risk', body: 'Call booked for Tuesday', at: '2026-12-23T07:00:00Z', read: false, link: 'customers/cu5', ruleId: 'ru3' },
  { id: 'nt8', to: 'u9', title: 'New case from Pulse Night Events', body: 'SUP-1036, ticket scanner needs signal', at: '2026-12-26T18:20:00Z', read: false, link: 'support?open=s1036' },
  { id: 'nt9', to: 'u2', title: 'Tobi asked for a tighter headline', body: 'Second term campaign', at: '2026-12-21T12:00:00Z', read: true, link: 'messages/d-4' },
];

export const AUDIT: AuditEvent[] = [
  { id: 'au1', at: '2026-12-23T15:10:00Z', by: 'u7', action: 'Imported a bank statement', object: 'operating-statement-q4.csv' },
  { id: 'au2', at: '2026-12-23T12:00:00Z', by: 'u4', action: 'Submitted payroll', object: 'December 2026' },
  { id: 'au3', at: '2026-12-22T14:20:00Z', by: 'u8', action: 'Approved a payment', object: 'Resumption campaign deposit' },
  { id: 'au4', at: '2026-12-14T08:10:00Z', by: 'u4', action: 'Added a person', object: 'Lisa Wang' },
  { id: 'au5', at: '2026-12-09T15:00:00Z', by: 'u7', action: 'Reversed a transaction', object: 'School campaigns, entered twice' },
  { id: 'au6', at: '2026-10-09T16:30:00Z', by: 'u6', action: 'Froze the quarterly review', object: 'Q3 2026' },
  { id: 'au7', at: '2026-10-09T16:00:00Z', by: 'u8', action: 'Closed the quarter', object: 'Q3 2026' },
];
