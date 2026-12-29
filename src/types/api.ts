import type { Permission } from '../lib/access';

/* What the backend answers with, under the names it uses. Money is whole kobo
   or cents. Ids are given by the backend and never made here. */

export type ID = string;
/** YYYY-MM-DD */
export type Day = string;
/** A moment in UTC. */
export type Moment = string;
/** Such as 2026-Q4 */
export type QuarterId = string;

export type CurrencyCode = 'NGN' | 'USD' | 'EUR' | 'GBP';
export type RoleKey = 'owner' | 'admin' | 'finance_admin' | 'finance_reviewer' | 'product_lead' | 'hr' | 'staff' | 'support' | 'auditor';

export interface HistoryItem {
  at: Moment;
  by: ID | null;
  text: string;
}

/* ---------------------------------------------------------------- the person */

export interface Company {
  slug: string;
  name: string;
  memberId: ID;
  accessRole: RoleKey;
  permissions: Permission[];
  needsSecondStepSetup: boolean;
  trialEndsAt: Moment | null;
}

export interface Me {
  id: ID;
  name: string;
  email: string;
  secondStepOn: boolean;
  remindSecondStep: boolean;
  secondStepImportant: boolean;
  companies: Company[];
}

export interface Device {
  id: ID;
  device: string;
  signedInAt: Moment;
  lastSeenAt: Moment;
  current: boolean;
}

export interface SecondStepSetup {
  qrCode: string;
  secret: string;
  setupLink: string;
}

export interface Invite {
  company: string;
  invitedBy: string;
  name: string;
  email: string;
  title: string;
  role: string;
  hasAccount: boolean;
}

/* --------------------------------------------------------------- the company */

export interface Brand {
  tradingName: string;
  logo: string | null;
  registeredName?: string;
  address?: string;
  email?: string;
  phone?: string;
  payTo?: string;
  taxId?: string;
  footer?: string;
}

export interface Unit {
  id: ID;
  name: string;
  kind: 'Product' | 'Department' | 'Cost centre';
  legalEntity: string;
  leadId: ID | null;
  slot: number;
  invoicePrefix: string;
  brand: Brand;
  version: number;
}

export type Availability = 'Available' | 'In a meeting' | 'Away' | 'On leave';

export interface Member {
  id: ID;
  name: string;
  title: string;
  department: string;
  location: string;
  availability: Availability;
  photo: string | null;
  accessRole: RoleKey;
  unitIds: 'all' | ID[];
  managerId: ID | null;
  startDate: Day | null;
  status: 'active' | 'invited' | 'offboarded';
  version: number;
  /** Missing when the company hides contact details. */
  email?: string;
  phone?: string;
}

export interface Announcement {
  id: ID;
  title: string;
  body: string;
  by: ID;
  at: Moment;
}

export interface CompanySettings {
  slug: string;
  name: string;
  legalName: string;
  baseCurrency: CurrencyCode;
  timezone: string;
  showContacts: boolean;
  trialEndsAt: Moment | null;
  closedQuarters: QuarterId[];
  version: number;
  /** The rest is there only for roles that may see settings or finance. */
  approvalThreshold?: number;
  openingDate?: Day;
  allocation?: Array<{ unitId: ID; pct: number | string }>;
  allocationBasis?: string;
  sharedUnitId?: ID | null;
}

export interface Bootstrap {
  me: { memberId: ID; accessRole: RoleKey; permissions: Permission[] };
  company: CompanySettings;
  units: Unit[];
  members: Member[];
  announcements: Announcement[];
}

export interface Role {
  key: RoleKey;
  name: string;
  builtIn: boolean;
  permissions: Permission[];
}

export interface Roles {
  permissions: Array<{ key: Permission; label: string }>;
  roles: Role[];
}

export interface AuditEvent {
  id: ID;
  at: Moment;
  by: ID | null;
  byName: string;
  action: string;
  object: string;
  recordType: string | null;
  recordId: ID | null;
  ip: string;
  details: Record<string, unknown>;
}

export interface AuditPage {
  events: AuditEvent[];
  next: string | null;
}

/* -------------------------------------------------------- teams, onboarding */

export interface Team {
  id: ID;
  name: string;
  privacy: 'open' | 'private' | 'hidden';
  access: 'member' | 'open' | 'locked';
  /** A locked team shows its name and nothing else. */
  purpose?: string;
  leadId?: ID | null;
  memberIds?: ID[];
  incomingShares?: 'allow' | 'approval' | 'blocked';
  version?: number;
}

export type OnboardingPhase = 'Before day 1' | 'Week 1' | 'Week 2' | 'First month';

export interface OnboardingStep {
  id: ID;
  title: string;
  description: string;
  phase: OnboardingPhase;
  category: string;
  owner: 'HR' | 'IT' | 'Manager' | 'New hire';
  due: Day;
  done: boolean;
  doneAt: Moment | null;
  doneBy: ID | null;
  canTick: boolean;
}

export interface OnboardingPlan {
  memberId: ID;
  buddyId: ID | null;
  tasks: OnboardingStep[];
}

export interface Offboarded {
  member: Member;
  handedTo: ID | null;
  moved: Record<'reports' | 'teams' | 'units' | 'customers' | 'projects' | 'tasks' | 'goals' | 'budgets', number>;
}

/* ---------------------------------------------------- customers and projects */

export type Stage = 'Lead' | 'Contacted' | 'Demo' | 'Trial' | 'Active' | 'At risk' | 'Churned';
export type Priority = 'Low' | 'Normal' | 'High' | 'Urgent';

export interface Contact {
  id: ID;
  name: string;
  role: string;
  email: string;
  phone: string;
}

export interface Customer {
  id: ID;
  name: string;
  legalName: string;
  type: 'Business' | 'Person';
  unitId: ID;
  ownerId: ID;
  stage: Stage;
  location: string;
  source: string;
  priority: Priority;
  tags: string[];
  plan: string;
  quantity: number;
  billingPeriod: string;
  renewalDate: Day | null;
  lastContact: Day | null;
  nextFollowUp: Day | null;
  consent: boolean;
  lossReason: string;
  contacts: Contact[];
  version: number;
}

export interface Statement {
  customerId: ID;
  lines: Array<{ date: Day; kind: string; ref: string; currency: CurrencyCode; amount: number; owed: number }>;
  totals: Array<{ currency: CurrencyCode; billed: number; credited: number; received: number; refunded: number; owed: number }>;
}

export interface Project {
  id: ID;
  name: string;
  kind: 'Project' | 'Event' | 'Campaign' | 'Contract';
  status: 'Planned' | 'Active' | 'On hold' | 'Done';
  unitId: ID;
  ownerId: ID;
  customerId: ID | null;
  memberIds: ID[];
  start: Day;
  end: Day;
  description: string;
  budget: number;
  version: number;
}

/* --------------------------------------------------- tasks, home, calendar */

export type TaskStatus = 'Backlog' | 'Ready' | 'Doing' | 'Blocked' | 'Review' | 'Done';

export interface CheckItem {
  id: ID;
  title: string;
  done: boolean;
}

export interface Task {
  id: ID;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  due: Day | null;
  late: boolean;
  completedAt: Moment | null;
  estimateHours: number | null;
  actualHours: number | null;
  projectId: ID | null;
  unitId: ID;
  assigneeId: ID | null;
  reviewerId: ID | null;
  goalId: ID | null;
  source: string;
  blockedReason: string;
  dependsOn: ID[];
  subtasks: CheckItem[];
  acceptance: CheckItem[];
  commentCount: number;
  createdBy: ID | null;
  createdAt: Moment;
  canEdit: boolean;
  version: number;
}

export interface TaskDetail extends Task {
  comments: Array<{ id: ID; by: ID; at: Moment; body: string }>;
  history: HistoryItem[];
}

export type GoalMeasure = 'number' | 'percent' | 'money' | 'days' | 'hours';
export type GoalOutcome = 'achieved' | 'partial' | 'missed' | 'overdue' | 'not_measured' | 'on_track';

export interface Goal {
  id: ID;
  title: string;
  level: 'Company' | 'Product' | 'Team';
  unitId: ID | null;
  ownerId: ID;
  quarter: QuarterId;
  measure: GoalMeasure;
  direction: 'increase' | 'decrease';
  baseline: number;
  target: number;
  actual: number | null;
  threshold: number;
  weight: number;
  priority: 'Must achieve' | 'Stretch';
  deadline: Day;
  source: string;
  evidence: string[];
  comment: string;
  approvedBy: ID | null;
  approvedAt: Moment | null;
  progress: number;
  outcome: GoalOutcome;
  version: number;
}

export interface GoalDetail extends Goal {
  history: HistoryItem[];
  changes: Array<{ at: Moment; by: ID | null; reason: string; before: Partial<Goal> }>;
}

/** Two numbers that are never mixed: goals fully reached, and distance covered. */
export interface Score {
  committed: number;
  achieved: number;
  successRate: number | null;
  weighted: number | null;
}

export interface Scores {
  all: Score;
  mustAchieve: Score;
  stretch: Score;
}

export interface GoalsPage {
  goals: Goal[];
  scores: Scores;
  frozen: boolean;
}

export interface Review {
  quarter: QuarterId;
  frozen: boolean;
  frozenBy: ID | null;
  frozenAt: Moment | null;
  note: string;
  scores: Scores;
  goals: Goal[];
  warnings: Array<{ code: string; message: string; goalIds: ID[] }>;
  figures: { revenue: number; operatingProfit: number; operatingMargin: number | null } | null;
  budgets: Array<{ id: ID; name: string; unitId: ID; approved: number; spent: number; committed: number; left: number }> | null;
}

export interface Figures {
  revenue: number;
  directCosts: number;
  grossProfit: number;
  grossMargin: number | null;
  expenses: number;
  operatingProfit: number;
  operatingMargin: number | null;
  otherIncome: number;
  netProfit: number;
}

export interface Home {
  today: Day;
  late: Task[];
  dueToday: Task[];
  next: Task[];
  waitingForYou: number;
  goals: Goal[];
  figures: (Figures & { quarter: QuarterId }) | null;
  lateInvoices: number | null;
  followUps: Array<{ customerId: ID; name: string; day: Day }>;
}

export interface CalendarItem {
  kind: 'Task' | 'Project' | 'Goal' | 'Invoice' | 'Follow-up' | 'Expense' | 'Cancel by';
  id: ID;
  day: Day;
  title: string;
  unitId: ID | null;
  link: string;
  status?: string;
}

export interface WaitingItem {
  id: ID;
  kind: 'Payment' | 'Expense' | 'Budget' | 'Task review';
  title: string;
  ref: string;
  status: string;
  version: number;
  link: string;
  detail?: string;
  amount?: number | null;
}

export interface Approvals {
  waiting: WaitingItem[];
  asked: WaitingItem[];
  decided: Array<{ id: ID; action: string; object: string; at: Moment }>;
}

/* ----------------------------------------------------------------- reports */

export interface Overview {
  from: Day;
  to: Day;
  currency: CurrencyCode;
  madeAt: Moment;
  quarter: QuarterId;
  comparedWith: QuarterId;
  totals: Figures;
  before: Figures;
  /** Six months, each named by its first day. */
  months: Array<{ month: Day; revenue: number; costs: number; profit: number }>;
  /** The bank parts are null for people who only see some units. */
  banks: Array<{ accountId: ID; name: string; currency: CurrencyCode; balance: number; balanceInNaira: number }> | null;
  cash: number | null;
  heldForOthers: number | null;
  customersOwe: number;
  unmatchedBankLines: number | null;
  unfinished: number;
}

/* ------------------------------------------------------ accounts, the ledger */

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'other_income' | 'direct_cost' | 'expense';

export interface Account {
  id: ID;
  code: string;
  name: string;
  type: AccountType;
  group: string;
  currency: CurrencyCode;
  isBank: boolean;
  systemRole: string | null;
  /** False for the accounts the backend fills in by itself. */
  canChoose: boolean;
  active: boolean;
  version: number;
  /** Balances are there only for people who see every unit. */
  opening?: number;
  openingRate?: number | string | null;
  balance?: number;
  balanceInNaira?: number;
}

export type TxKind = 'receipt' | 'payment' | 'transfer' | 'reversal';
export type TxStatus = 'draft' | 'submitted' | 'approved' | 'posted' | 'reconciled' | 'rejected' | 'reversed';

export interface Split {
  accountId: ID;
  unitId: ID;
  activityId?: ID | null;
  amount: number;
  note?: string;
}

export interface Allocation {
  invoiceId: ID;
  amount: number;
}

export interface Transaction {
  id: ID;
  ref: string;
  kind: TxKind;
  status: TxStatus;
  occurredAt: Moment;
  postingDate: Day;
  amount: number;
  currency: CurrencyCode;
  fxRate: number | string | null;
  fxSource: string;
  baseAmount: number | null;
  bankAccountId: ID;
  toAccountId: ID | null;
  channel: string;
  externalRef: string;
  customerId: ID | null;
  counterparty: string;
  memo: string;
  evidence: string[];
  reason: string;
  splits: Split[];
  allocations: Allocation[];
  createdBy: ID;
  approvedBy: ID | null;
  receiptNo: string | null;
  expenseId: ID | null;
  recurringId: ID | null;
  reversalOf: ID | null;
  reversedBy: ID | null;
  /** Someone asked to reverse it, and that waits for approval. */
  reversalWaiting: ID | boolean | null;
  needsApproval: boolean;
  version: number;
}

export interface TransactionDetail extends Transaction {
  problems: string[];
  entry: Array<{ accountId: ID; unitId: ID; debit: number; credit: number }>;
  history: HistoryItem[];
}

export interface TransactionsPage {
  transactions: Transaction[];
  summary: { moneyIn: number; receipts: number; moneyOut: number; payments: number; unfinished: number; posted: number; matched: number } | null;
  next: string | null;
}

/* ----------------------------------------------------- invoices and receipts */

export type InvoiceLabel = 'Draft' | 'Approved' | 'Issued' | 'Part paid' | 'Paid' | 'Overdue' | 'Void';

export interface Invoice {
  id: ID;
  number: string;
  unitId: ID;
  customerId: ID;
  status: 'draft' | 'approved' | 'issued' | 'void';
  /** What people read: it knows about payments and days late. */
  label: InvoiceLabel;
  received: number;
  credited: number;
  outstanding: number;
  daysLate: number;
  issueDate: Day;
  dueDate: Day;
  currency: CurrencyCode;
  fxRate: number | string;
  total: number;
  tax: number;
  recognition: 'immediate' | 'term';
  termStart: Day | null;
  termEnd: Day | null;
  notes: string;
  approvedBy: ID | null;
  voidReason: string;
  createdBy: ID;
  version: number;
}

export interface InvoiceLine {
  description: string;
  qty: number | string;
  unitPrice: number;
  discountPct: number | string;
  taxPct: number | string;
  accountId: ID;
  net?: number;
  tax?: number;
}

export interface InvoiceBrand {
  name: string;
  legalName?: string;
  address?: string;
  email?: string;
  phone?: string;
  payTo?: string;
  taxId?: string;
  footer?: string;
  logoUrl?: string | null;
  customer?: { name: string; legalName?: string; location?: string; contact?: string; email?: string };
}

export interface InvoiceDetail extends Invoice {
  lines: InvoiceLine[];
  payments: Array<{ transactionId: ID; ref: string; receiptNo: string | null; kind: TxKind; date: Day; amount: number; status: TxStatus }>;
  creditNotes: Array<{ id: ID; number: string; amount: number; date: Day; reason: string }>;
  revenuePlan: Array<{ month: string; date: Day; accountId: ID; amount: number; posted: boolean }>;
  /** How the paper looked on the day it was issued. Null for a draft. */
  brand: InvoiceBrand | null;
  history: HistoryItem[];
}

export interface InvoiceSummary {
  currency: CurrencyCode;
  billed: number;
  received: number;
  outstanding: number;
  overdue: number;
  overdueCount: number;
  drafts: number;
}

export interface InvoicesPage {
  invoices: Invoice[];
  /** One for each currency. They are never added together. */
  summary: InvoiceSummary[] | null;
  next: string | null;
}

export interface TermPreview {
  invoices: Array<{ customerId: ID; name: string; quantity: number; unitPrice: number; total: number; problem: string }>;
  total: number;
  ready: boolean;
}

export interface Receipt {
  id: ID;
  receiptNo: string;
  ref: string;
  date: Day;
  from: string;
  customerId: ID | null;
  amount: number;
  currency: CurrencyCode;
  channel: string;
  externalRef: string;
  memo: string;
  invoices: Array<{ invoiceId: ID; number: string; amount: number; outstanding: number }>;
  cancelled: boolean;
}

export interface ReceiptsPage {
  receipts: Receipt[];
  next: string | null;
}

/* -------------------------------------------------- budgets and expenses */

export interface BudgetLine {
  accountId: ID;
  approved: number;
  reforecast: number | null;
  spent: number;
  committed: number;
  left: number;
  baseline: number | null;
}

export interface Budget {
  id: ID;
  name: string;
  unitId: ID;
  projectId: ID | null;
  /** A quarter or a whole year. */
  period: string;
  ownerId: ID;
  fundingSource: string;
  createdBy: ID;
  status: 'draft' | 'approved' | 'change waiting';
  lines: BudgetLine[];
  totals: { approved: number; spent: number; committed: number; left: number };
  waiting: { number: number; changedBy: ID; reason: string; lines: Array<{ accountId: ID; approved: number; reforecast: number | null }> } | null;
  versions: Array<{ number: number; reason: string; changedBy: ID; changedAt: Moment; approvedBy: ID | null; approvedAt: Moment | null; total: number }>;
  version: number;
}

export interface BudgetDetail extends Budget {
  history: HistoryItem[];
}

export interface ExpenseRequest {
  id: ID;
  title: string;
  vendor: string;
  amount: number;
  unitId: ID;
  accountId: ID;
  projectId: ID | null;
  neededBy: Day | null;
  reason: string;
  status: 'requested' | 'approved' | 'rejected' | 'paid';
  requestedBy: ID;
  decidedBy: ID | null;
  decidedAt: Moment | null;
  decision: string;
  transactionId: ID | null;
  canDecide: boolean;
  budgetLeft: number | null;
  fitsBudget: boolean | null;
  createdAt: Moment;
  version: number;
}

export interface RecurringPayment {
  id: ID;
  vendor: string;
  amount: number;
  currency: CurrencyCode;
  unitId: ID;
  accountId: ID;
  cadence: 'Monthly' | 'Quarterly' | 'Yearly';
  nextDue: Day;
  cancelBy: Day | null;
  active: boolean;
  version: number;
}

export interface RecurringPage {
  recurring: RecurringPayment[];
  monthlyAverage: Array<{ currency: CurrencyCode; amount: number }>;
}

/* -------------------------------------------------------- closing a quarter */

export interface ClosingNote {
  code: string;
  message: string;
  refs: string[];
}

export interface TrialRow {
  accountId: ID;
  code: string;
  name: string;
  debit: number;
  credit: number;
}

export interface CloseCheck {
  quarter: QuarterId;
  closed: boolean;
  canClose: boolean;
  problems: ClosingNote[];
  warnings: ClosingNote[];
  trialBalance: TrialRow[];
  closedAt?: Moment;
  closedBy?: ID;
  note?: string;
}

export interface LedgerLine {
  entryId: ID;
  lineNo: number;
  date: Day;
  source: string;
  sourceId: ID | null;
  memo: string;
  accountId: ID;
  unitId: ID;
  debit: number;
  credit: number;
  currency: CurrencyCode | null;
  foreignAmount: number | null;
}

export interface LedgerPage {
  lines: LedgerLine[];
  totals: { debit: number; credit: number };
  next: string | null;
}

/* -------------------------------------------------------- the bank's side */

export type ColumnField = 'date' | 'narration' | 'debit' | 'credit' | 'amount' | 'reference';

export interface BankImport {
  id: ID;
  accountId: ID;
  fileName: string;
  /** "read" is uploaded and checked. Nothing is saved until it is confirmed. */
  status: 'read' | 'saved';
  mapping: Partial<Record<ColumnField, string>>;
  saved: number;
  repeated: number;
  rejected: number;
  createdBy: ID;
  createdAt: Moment;
  version: number;
}

export interface ImportLine {
  line: number;
  date: Day | null;
  narration: string;
  amount: number | null;
  reference: string;
  state: 'ready' | 'repeated' | 'rejected';
  problem: string;
  raw: unknown;
}

export interface ImportPreview extends BankImport {
  columns: string[];
  needsColumns: boolean;
  counts: { ready: number; repeated: number; rejected: number };
  total: number;
  rows: ImportLine[];
}

export interface BankRow {
  id: ID;
  accountId: ID;
  date: Day;
  narration: string;
  amount: number;
  reference: string;
  status: 'unmatched' | 'matched' | 'excluded';
  reason: string;
  matches: Array<{ transactionId: ID; ref: string; counterparty: string; amount: number }>;
  version: number;
}

export interface BankRowsPage {
  rows: BankRow[];
  next: string | null;
}

export interface Suggestion {
  transactionId: ID;
  ref: string;
  counterparty: string;
  date: Day;
  amount: number;
  points: number;
  confidence: 'High' | 'Medium' | 'Low';
  reasons: string[];
}

export interface BankSummary {
  accountId: ID;
  currency: CurrencyCode;
  statement: number;
  books: number;
  difference: number;
  lines: number;
  unmatched: number;
  matched: number;
  excluded: number;
  /** 0 to 100. */
  doneShare: number;
}

/* --------------------------------------------------------------- reports */

export interface ExpenseDetail extends ExpenseRequest {
  history: HistoryItem[];
}

export interface ProfitAndLoss {
  from: Day;
  to: Day;
  currency: CurrencyCode;
  madeAt: Moment;
  quarter: QuarterId;
  basis: 'earned' | 'paid';
  comparedWith: QuarterId;
  rows: Array<{ accountId: ID; code: string; name: string; type: AccountType; group: string; amount: number; before: number }>;
  totals: Figures;
  before: Figures;
  byUnit: Array<Figures & { unitId: ID; sharedCosts: number | null; afterSharedCosts: number | null }>;
}

export interface SheetRow {
  accountId: ID | null;
  code: string;
  name: string;
  group: string;
  amount: number;
}

export interface BalanceSheet {
  day: Day;
  currency: CurrencyCode;
  madeAt: Moment;
  assets: SheetRow[];
  liabilities: SheetRow[];
  equity: SheetRow[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  balances: boolean;
}

export type CashPurpose = 'operating' | 'investing' | 'financing' | 'heldForOthers';
interface CashSum {
  in: number;
  out: number;
  net: number;
}

export interface CashFlow {
  from: Day;
  to: Day;
  currency: CurrencyCode;
  madeAt: Moment;
  quarter: QuarterId;
  start: number;
  openingBalances: number;
  rows: Array<CashSum & { accountId: ID; name: string; purpose: CashPurpose }>;
  /** Only the purposes that moved money. */
  purposes: Partial<Record<CashPurpose, CashSum>>;
  net: number;
  end: number;
  balances: boolean;
}

export interface TrialBalance {
  quarter: QuarterId;
  day: Day;
  currency: CurrencyCode;
  madeAt: Moment;
  rows: TrialRow[];
  debit: number;
  credit: number;
}

export interface Late {
  notDue: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  over90: number;
  total: number;
}

export interface Receivables {
  day: Day;
  currency: CurrencyCode;
  madeAt: Moment;
  totals: Late;
  customers: Array<Late & { customerId: ID }>;
}

export interface WorkTotals {
  finished: number;
  onTime: number;
  withDue: number;
  open: number;
  late: number;
  estimateHours: number;
  actualHours: number;
  onTimeShare: number | null;
}

export interface TeamReport {
  quarter: QuarterId;
  totals: WorkTotals;
  /** memberId is null for work given to nobody. */
  people: Array<WorkTotals & { memberId: ID | null }>;
  goals: Array<{ unitId: ID; committed: number; achieved: number; successRate: number | null; weighted: number | null }>;
}
