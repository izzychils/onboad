import type { Invoice, Member, ReviewSnapshot, TenantData, Transaction } from '../types/workspace';
import { buildLedger, profitAndLoss } from '../lib/finance';
import { outcomeOf, scorecard } from '../lib/goals';
import { quarterOf } from '../lib/format';
import { ACCOUNTS, FINANCE } from './seedFinance';
import { ANNOUNCEMENTS, CONVERSATIONS, MEMBERS, MESSAGES, ONBOARDING, ORG, RESOURCES, TEAMS, UNITS } from './seedPeople';
import { AUDIT, CABINETS, CONTRACTS, FILES, GOALS, NOTIFICATIONS, PROJECTS, RULES, TABLES, TASKS, TICKETS } from './seedWork';

/** Ties each milestone to the invoice that billed it, in order. */
const billedContracts = CONTRACTS.map((contract) => {
  const billed = FINANCE.invoices.filter((i) => i.customerId === contract.customerId);
  return { ...contract, milestones: contract.milestones.map((m, i) => ({ ...m, invoiceId: billed[i]?.id })) };
});

const N = (naira: number) => Math.round(naira * 100);

const mecurix = (): TenantData => {
  const { events, ...finance } = FINANCE;
  const base: TenantData = {
    org: ORG, units: UNITS, members: MEMBERS, teams: TEAMS, announcements: ANNOUNCEMENTS, ...finance,
    projects: [...PROJECTS, ...events], tasks: TASKS, goals: GOALS, reviews: [], tickets: TICKETS, conversations: CONVERSATIONS, messages: MESSAGES,
    cabinets: CABINETS, files: FILES, contracts: billedContracts, tables: TABLES, rules: RULES, ruleRuns: [], notifications: NOTIFICATIONS, audit: AUDIT,
    onboarding: ONBOARDING, resources: RESOURCES, savedSearches: [],
  };

  // The third quarter is already frozen: 17 of 20 goals achieved, 85%.
  const goals = base.goals.filter((g) => g.quarter === '2026-Q3');
  const card = scorecard(goals, '2026-10-01');
  const profit = profitAndLoss(buildLedger(base), base.accounts, (l) => quarterOf(l.date) === '2026-Q3');
  const review: ReviewSnapshot = {
    quarter: '2026-Q3', frozenAt: '2026-10-09T16:30:00Z', frozenBy: 'u6', committed: card.committed, achieved: card.achieved,
    successRate: card.successRate ?? 0, weighted: card.weighted ?? 0,
    outcomes: goals.map((g) => ({ goalId: g.id, title: g.title, outcome: outcomeOf(g, '2026-10-01'), actual: g.actual, target: g.target })),
    revenue: profit.revenue, operatingProfit: profit.operatingProfit,
    note: 'Strong on delivery. Hiring slipped and one host moved into the next quarter.',
  };
  return { ...base, reviews: [review] };
};

/* --------------------------------------------------------------- tenant two
   A second, unrelated company. It exists to prove that switching company
   changes everything: people, ledger, chats, search and settings.            */

const kestrel = (): TenantData => {
  const people: Array<[string, string, string, string, Member['accessRole'], string | null]> = [
    ['u6', 'Ifeoma Nwosu', 'Non-executive director', 'Leadership', 'owner', null],
    ['k1', 'Musa Danjuma', 'Managing director', 'Leadership', 'admin', 'u6'],
    ['k2', 'Efe Omoregie', 'Bookkeeper', 'Finance', 'finance_admin', 'k1'],
    ['k3', 'Hauwa Idris', 'Shop manager', 'Shops', 'staff', 'k1'],
  ];
  const brand = {
    tradingName: 'Kestrel Foods', registeredName: 'Kestrel Foods Ltd', address: '4 Example Road, Kano', email: 'orders@kestrelfoods.example', phone: '+234 800 000 0900',
    payTo: 'Trading account, 0000000009', taxId: 'TIN 00000000-0009', footer: 'Thank you for your order.',
  };
  const bank = { ...ACCOUNTS[0], name: 'Trading account', opening: N(1800000) };
  const accounts = [bank, ...ACCOUNTS.filter((a) => !a.isBank)];
  const invoices: Invoice[] = [0, 1, 2].map((i) => ({
    id: `kinv${i + 1}`, number: `KF-2026-00${i + 1}`, unitId: 'kw', customerId: `kc${i + 1}`, issueDate: `2026-1${i}-05`, dueDate: `2026-1${i}-19`, status: 'issued', currency: 'NGN', fxRate: 1,
    lines: [{ description: 'Mixed cartons', qty: 40 + i * 15, unitPrice: N(18500), discountPct: 0, taxPct: 0, accountId: 'a-4020' }], recognition: 'immediate', notes: '', creditNotes: [], createdBy: 'k2', approvedBy: 'u6',
    history: [{ at: `2026-1${i}-05T09:00:00Z`, by: 'k2', text: 'Issued to the customer' }],
  }));
  const row = (id: number, date: string, kind: 'receipt' | 'payment', amount: number, counterparty: string, memo: string, extra: Partial<Transaction>): Transaction => ({
    id: `ktx${id}`, ref: `TX-000${id}`, kind, status: 'posted', occurredAt: `${date}T10:00:00Z`, postingDate: date, amount, currency: 'NGN', fxRate: 1, bankAccountId: 'a-1010', channel: 'Bank transfer',
    externalRef: `KF${id}0${id}`, counterparty, splits: [], allocations: [], evidence: ['proof.pdf'], memo, createdBy: 'k2', approvedBy: 'u6', history: [{ at: `${date}T10:00:00Z`, by: 'k2', text: 'Posted to the ledger' }], ...extra,
  });
  return {
    org: {
      ...ORG, id: 'kestrel-foods', name: 'Kestrel Foods', legalName: 'Kestrel Foods Ltd', approvalThreshold: N(100000), closedQuarters: ['2026-Q3'], sharedUnitId: 'kw', allocation: [{ unitId: 'kw', pct: 60 }, { unitId: 'kr', pct: 40 }],
      allocationBasis: 'Share of sales', integrations: ORG.integrations.filter((i) => i.id === 'csv' || i.id === 'manual' || i.id === 'checkout'),
    },
    units: [
      { id: 'kw', name: 'Wholesale', kind: 'Department', legalEntity: 'Kestrel Foods Ltd', leadId: 'k1', slot: 1, invoicePrefix: 'KF', brand },
      { id: 'kr', name: 'Shops', kind: 'Department', legalEntity: 'Kestrel Foods Ltd', leadId: 'k3', slot: 2, invoicePrefix: 'KS', brand },
    ],
    members: people.map(([id, name, title, department, accessRole, managerId]) => ({
      id, name, title, department, accessRole, managerId, unitIds: 'all', email: `${name.toLowerCase().replace(' ', '.')}@kestrelfoods.example`, phone: '+234 800 000 0900', location: 'Kano', availability: 'Available', startDate: '2024-03-01', status: 'active',
    })),
    teams: [{ id: 'kt1', name: 'Shop floor', purpose: 'Daily running of both shops.', leadId: 'k3', memberIds: ['k3', 'k1', 'u6'], privacy: 'open', incomingShares: 'allow' }],
    announcements: [{ id: 'ka1', title: 'Stock count on Thursday', body: 'Both shops open at noon that day.', by: 'k1', at: '2026-12-22T09:00:00Z' }],
    accounts, invoices,
    transactions: [
      row(1, '2026-10-16', 'receipt', N(740000), 'Mama Kudi Stores', 'Payment for KF-2026-001', { customerId: 'kc1', receiptNo: 'RCT-0001', allocations: [{ invoiceId: 'kinv1', amount: N(740000) }] }),
      row(2, '2026-11-21', 'receipt', N(600000), 'Sabon Market Union', 'Part payment for KF-2026-002', { customerId: 'kc2', receiptNo: 'RCT-0002', allocations: [{ invoiceId: 'kinv2', amount: N(600000) }] }),
      row(3, '2026-11-03', 'payment', N(520000), 'Farm Direct', 'Produce', { splits: [{ accountId: 'a-5030', unitId: 'kw', amount: N(520000) }] }),
      row(4, '2026-12-03', 'payment', N(90000), 'Danlami Transport', 'Deliveries', { splits: [{ accountId: 'a-6020', unitId: 'kw', amount: N(90000) }] }),
      row(5, '2026-12-19', 'receipt', N(315000), 'Shop sales', 'Weekly shop takings', { channel: 'Cash', splits: [{ accountId: 'a-4020', unitId: 'kr', amount: N(315000) }] }),
    ],
    bankImports: [], bankRows: [], budgets: [], expenseRequests: [], recurring: [], compensation: [], payrollRuns: [], projects: [],
    tasks: [
      { ...TASKS[0], id: 'kk1', title: 'Count stock in both shops', projectId: undefined, unitId: 'kr', assigneeId: 'k3', createdBy: 'k1', reviewerId: undefined, status: 'Ready', due: '2026-12-31', acceptance: [], comments: [], history: [] },
      { ...TASKS[0], id: 'kk2', title: 'Agree January prices', projectId: undefined, unitId: 'kw', assigneeId: 'u6', createdBy: 'k1', reviewerId: undefined, status: 'Doing', due: '2026-12-30', acceptance: [], comments: [], history: [] },
    ],
    goals: [
      { ...GOALS[20], id: 'kg1', title: 'Sign 5 new wholesale buyers', unitId: 'kw', ownerId: 'k1', baseline: 0, target: 5, actual: 3, source: 'Order book', evidence: [], taskIds: [], comment: '', history: [] },
      { ...GOALS[20], id: 'kg2', title: 'Cut waste below 4%', unitId: 'kr', ownerId: 'k3', measure: 'percent', direction: 'decrease', baseline: 7, target: 4, actual: 3.8, source: 'Stock count', evidence: [], taskIds: [], comment: '', history: [] },
    ],
    reviews: [],
    customers: ['Mama Kudi Stores', 'Sabon Market Union', 'Gwale Caterers'].map((name, i) => ({
      ...FINANCE.customers[0], id: `kc${i + 1}`, name, legalName: name, unitId: 'kw', stage: 'Active' as const, location: 'Kano', ownerId: 'k1', tags: [], plan: 'Weekly cartons', quantity: 1, billingPeriod: 'Monthly' as const,
      contacts: [{ id: `kc${i}-1`, name: 'Purchasing desk', role: 'Buyer', email: 'buyer@customer.example', phone: '+234 800 000 0901' }], notes: [], renewalDate: '2027-06-30',
    })),
    tickets: [],
    conversations: [{ id: 'kc-shop', kind: 'team', name: 'Shop floor', teamId: 'kt1', memberIds: [] }],
    messages: [
      { id: 'km1', conversationId: 'kc-shop', authorId: 'k3', at: '2026-12-23T09:00:00Z', body: 'Second fridge is back. Restocking now.', attachments: [], reactions: {} },
      { id: 'km2', conversationId: 'kc-shop', authorId: 'k1', at: '2026-12-23T09:08:00Z', body: 'Good. Count it tonight, please.', attachments: [], reactions: {} },
    ],
    cabinets: [{ id: 'kcab1', name: 'Company', parentId: null, access: 'company', roles: [], memberIds: [] }],
    files: [{ id: 'kf1', cabinetId: 'kcab1', title: 'Price list', format: 'XLSX', ownerId: 'k1', tags: ['pricing'], versions: [{ version: 1, at: '2026-12-01T10:00:00Z', by: 'k1', size: 42000, note: 'First version' }], linked: [], text: 'cartons prices' }],
    contracts: [], tables: [], rules: RULES.slice(0, 2).map((r) => ({ ...r, ownerId: 'k1' })), ruleRuns: [], notifications: [],
    audit: [{ id: 'kau1', at: '2026-12-01T10:00:00Z', by: 'k1', action: 'Uploaded a file', object: 'Price list' }],
    onboarding: [], resources: [], savedSearches: [],
  };
};

/** Fresh copies, so nothing on screen can mutate the originals. */
export const createSeed = (): Record<string, TenantData> => {
  const tenants = [mecurix(), kestrel()];
  return Object.fromEntries(tenants.map((tenant) => [tenant.org.id, structuredClone(tenant)]));
};
