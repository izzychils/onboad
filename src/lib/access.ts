import type { AccessRole, Cabinet, Conversation, ID, Member, Team, TenantData } from '../types/workspace';

/**
 * Who can see what.
 *
 * This shapes the interface: menus, routes, search and every list read from the
 * scoped data below. It runs in the browser, so it is not a security boundary.
 * The API has to enforce the same rules when it exists.
 */

export type Permission =
  | 'finance.overview'
  | 'ledger.view'
  | 'finance.record'
  | 'finance.approve'
  | 'finance.close'
  | 'finance.import'
  | 'invoice.view'
  | 'invoice.manage'
  | 'budget.view'
  | 'budget.manage'
  | 'payroll.view'
  | 'payroll.prepare'
  | 'payroll.approve'
  | 'payroll.record'
  | 'customers.view'
  | 'customers.manage'
  | 'support.view'
  | 'support.manage'
  | 'goals.manage'
  | 'goals.freeze'
  | 'work.all'
  | 'people.manage'
  | 'documents.manage'
  | 'contracts.view'
  | 'contracts.manage'
  | 'tables.view'
  | 'tables.manage'
  | 'reports.view'
  | 'reports.finance'
  | 'settings.view'
  | 'settings.manage'
  | 'audit.view'
  | 'export';

export const PERMISSION_LABEL: Record<Permission, string> = {
  'finance.overview': 'See financial performance',
  'ledger.view': 'See transactions and bank lines',
  'finance.record': 'Record and post transactions',
  'finance.approve': 'Approve transactions',
  'finance.close': 'Close a quarter',
  'finance.import': 'Import bank statements',
  'invoice.view': 'See invoices and receipts',
  'invoice.manage': 'Create and issue invoices',
  'budget.view': 'See budgets',
  'budget.manage': 'Edit and approve budgets',
  'payroll.view': 'See everyone\'s pay',
  'payroll.prepare': 'Prepare payroll',
  'payroll.approve': 'Approve payroll',
  'payroll.record': 'Record payroll payments',
  'customers.view': 'See customers',
  'customers.manage': 'Edit customers',
  'support.view': 'See support cases',
  'support.manage': 'Work on support cases',
  'goals.manage': 'Set goals and targets',
  'goals.freeze': 'Freeze a quarterly review',
  'work.all': 'See all work in their units',
  'people.manage': 'Invite people and change roles',
  'documents.manage': 'Create cabinets and share files',
  'contracts.view': 'See contracts',
  'contracts.manage': 'Edit contracts',
  'tables.view': 'See smart tables',
  'tables.manage': 'Create and edit tables',
  'reports.view': 'See team reports',
  'reports.finance': 'See financial statements',
  'settings.view': 'See settings',
  'settings.manage': 'Change settings, rules and branding',
  'audit.view': 'See the audit trail',
  export: 'Export data',
};

export const ALL_PERMISSIONS = Object.keys(PERMISSION_LABEL) as Permission[];

export const ROLE_LABEL: Record<AccessRole, string> = {
  owner: 'Owner',
  admin: 'Organisation admin',
  finance_admin: 'Finance admin',
  finance_reviewer: 'Finance reviewer',
  product_lead: 'Product lead',
  hr: 'HR',
  staff: 'Team member',
  support: 'Support agent',
  auditor: 'Auditor',
};

export const ROLE_PERMISSIONS: Record<AccessRole, Permission[]> = {
  owner: ALL_PERMISSIONS,
  admin: [
    'customers.view', 'customers.manage', 'support.view', 'support.manage', 'goals.manage', 'work.all',
    'people.manage', 'documents.manage', 'contracts.view', 'contracts.manage', 'tables.view', 'tables.manage',
    'reports.view', 'settings.view', 'settings.manage', 'audit.view',
  ],
  finance_admin: [
    'finance.overview', 'ledger.view', 'finance.record', 'finance.import', 'invoice.view', 'invoice.manage',
    'budget.view', 'budget.manage', 'payroll.view', 'payroll.record', 'customers.view', 'customers.manage',
    'contracts.view', 'tables.view', 'tables.manage', 'reports.view', 'reports.finance', 'export',
  ],
  finance_reviewer: [
    'finance.overview', 'ledger.view', 'finance.approve', 'finance.close', 'invoice.view', 'budget.view',
    'payroll.view', 'payroll.approve', 'customers.view', 'contracts.view', 'tables.view', 'reports.view',
    'reports.finance', 'audit.view', 'export',
  ],
  product_lead: [
    'finance.overview', 'invoice.view', 'budget.view', 'customers.view', 'customers.manage', 'support.view',
    'support.manage', 'goals.manage', 'work.all', 'contracts.view', 'tables.view', 'tables.manage', 'reports.view',
  ],
  hr: ['payroll.view', 'payroll.prepare', 'people.manage', 'documents.manage', 'contracts.view', 'contracts.manage', 'reports.view', 'tables.view'],
  staff: ['tables.view'],
  support: ['customers.view', 'support.view', 'support.manage', 'tables.view'],
  auditor: [
    'finance.overview', 'ledger.view', 'invoice.view', 'budget.view', 'customers.view', 'contracts.view',
    'reports.view', 'reports.finance', 'audit.view', 'export',
  ],
};

export type Can = (permission: Permission) => boolean;

export const canFor = (member: Member): Can => {
  const granted = new Set(ROLE_PERMISSIONS[member.accessRole]);
  return (permission) => member.status === 'active' && granted.has(permission);
};

export const isOnTeam = (team: Team, memberId: ID): boolean => team.memberIds.includes(memberId);

export const teamVisibility = (team: Team, me: Member): 'member' | 'open' | 'locked' | 'hidden' => {
  if (isOnTeam(team, me.id)) return 'member';
  if (team.privacy === 'open') return 'open';
  return team.privacy === 'private' ? 'locked' : 'hidden';
};

export const canOpenCabinet = (cabinet: Cabinet, me: Member, all: Cabinet[]): boolean => {
  const parent = cabinet.parentId ? all.find((c) => c.id === cabinet.parentId) : undefined;
  if (parent && !canOpenCabinet(parent, me, all)) return false;
  if (cabinet.access === 'company') return true;
  return cabinet.roles.includes(me.accessRole) || cabinet.memberIds.includes(me.id);
};

/** A team room follows its team, so moving someone changes access at once. */
export const roomMembers = (room: Conversation, teams: Team[]): ID[] =>
  room.teamId ? (teams.find((t) => t.id === room.teamId)?.memberIds ?? []) : room.memberIds;

/** The tenant's data with everything this person may not see already removed. */
export const scopeData = (data: TenantData, me: Member): TenantData => {
  const can = canFor(me);
  const units = me.unitIds;
  const unitOk = (id: ID | undefined) => units === 'all' || id === undefined || units.includes(id);
  const mine = (memberId: ID) => memberId === me.id;

  const teams = data.teams
    .filter((team) => teamVisibility(team, me) !== 'hidden')
    // A locked team shows its name and nothing else.
    .map((team) => (teamVisibility(team, me) === 'locked' ? { ...team, memberIds: [], purpose: '', leadId: '' } : team));

  const conversations = data.conversations.filter((room) => roomMembers(room, data.teams).includes(me.id));
  const roomIds = new Set(conversations.map((room) => room.id));

  const cabinets = data.cabinets.filter((cabinet) => canOpenCabinet(cabinet, me, data.cabinets));
  const cabinetIds = new Set(cabinets.map((cabinet) => cabinet.id));

  const projectOk = new Set(
    data.projects
      .filter((p) => unitOk(p.unitId) && (can('work.all') || can('finance.overview') || p.memberIds.includes(me.id)))
      .map((p) => p.id)
  );
  const myProjects = new Set(data.projects.filter((p) => p.memberIds.includes(me.id)).map((p) => p.id));

  const contracts = can('contracts.view')
    ? data.contracts.filter((c) =>
        c.type === 'Employee' ? can('payroll.view') || c.memberId === me.id : unitOk(c.unitId)
      )
    : data.contracts.filter((c) => c.memberId === me.id);

  return {
    ...data,
    units: data.units.filter((unit) => unitOk(unit.id)),
    teams,
    transactions: can('ledger.view') ? data.transactions : [],
    bankImports: can('ledger.view') ? data.bankImports : [],
    bankRows: can('ledger.view') ? data.bankRows : [],
    invoices: can('invoice.view') ? data.invoices.filter((i) => unitOk(i.unitId)) : [],
    budgets: can('budget.view') ? data.budgets.filter((b) => unitOk(b.unitId)) : [],
    expenseRequests: data.expenseRequests.filter(
      (r) => mine(r.requestedBy) || (can('budget.view') && unitOk(r.unitId))
    ),
    recurring: can('budget.view') ? data.recurring.filter((r) => unitOk(r.unitId)) : [],
    compensation: can('payroll.view') ? data.compensation : data.compensation.filter((c) => mine(c.memberId)),
    payrollRuns: can('payroll.view')
      ? data.payrollRuns
      : data.payrollRuns
          .map((run) => ({ ...run, lines: run.lines.filter((line) => mine(line.memberId)) }))
          .filter((run) => run.lines.length > 0),
    projects: data.projects.filter((p) => projectOk.has(p.id)),
    tasks: data.tasks.filter(
      (t) =>
        mine(t.assigneeId) ||
        mine(t.createdBy) ||
        t.reviewerId === me.id ||
        (can('work.all') ? unitOk(t.unitId) : t.projectId !== undefined && myProjects.has(t.projectId))
    ),
    goals: data.goals.filter((g) => g.level === 'Company' || unitOk(g.unitId)),
    customers: can('customers.view') ? data.customers.filter((c) => unitOk(c.unitId)) : [],
    tickets: can('support.view') ? data.tickets.filter((t) => unitOk(t.unitId)) : [],
    conversations,
    messages: data.messages.filter((m) => roomIds.has(m.conversationId)),
    cabinets,
    files: data.files.filter((f) => cabinetIds.has(f.cabinetId)),
    contracts,
    tables: can('tables.view') ? data.tables.filter((t) => unitOk(t.unitId)) : [],
    rules: can('settings.view') ? data.rules : [],
    ruleRuns: can('settings.view') ? data.ruleRuns : [],
    notifications: data.notifications.filter((n) => mine(n.to)),
    audit: can('audit.view') ? data.audit : [],
    onboarding: can('people.manage') || can('work.all') ? data.onboarding : data.onboarding.filter((p) => mine(p.memberId)),
    savedSearches: data.savedSearches.filter((s) => mine(s.by)),
  };
};

/** True if making `managerId` the manager of `memberId` would loop back round. */
export const createsCycle = (members: Member[], memberId: ID, managerId: ID | null): boolean => {
  const seen = new Set<ID>();
  let at: ID | null = managerId;
  while (at) {
    if (at === memberId || seen.has(at)) return true;
    seen.add(at);
    at = members.find((m) => m.id === at)?.managerId ?? null;
  }
  return false;
};
