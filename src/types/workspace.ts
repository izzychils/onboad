/**
 * Domain model for the workspace.
 *
 * Everything lives inside a `TenantData` record, one per company, so a screen
 * can never reach another tenant's rows by accident. Money is always an integer
 * in minor units (kobo, cents): never a float.
 */

export type ID = string;
export type Currency = 'NGN' | 'USD' | 'EUR' | 'GBP';
/** "2026-Q4" */
export type QuarterId = string;

export type AccessRole =
  | 'owner'
  | 'admin'
  | 'finance_admin'
  | 'finance_reviewer'
  | 'product_lead'
  | 'hr'
  | 'staff'
  | 'support'
  | 'auditor';

export interface HistoryItem {
  at: string;
  by: ID;
  text: string;
}

/* ------------------------------------------------------------ organisation */

export interface Integration {
  id: ID;
  name: string;
  description: string;
  status: 'active' | 'disabled' | 'planned';
}

export interface Organization {
  version?: number;
  id: ID;
  name: string;
  legalName: string;
  baseCurrency: Currency;
  timezone: string;
  /** Payments above this need a second person to approve them. */
  approvalThreshold: number;
  openingDate: string;
  closedQuarters: QuarterId[];
  /** How shared cost-centre spend is spread over the products. */
  allocation: Array<{ unitId: ID; pct: number }>;
  allocationBasis: string;
  sharedUnitId: ID;
  showContacts: boolean;
  integrations: Integration[];
}

export interface BrandProfile {
  tradingName: string;
  registeredName: string;
  address: string;
  email: string;
  phone: string;
  payTo: string;
  taxId: string;
  footer: string;
  /** Data URL of an uploaded logo. */
  logo?: string;
}

export interface Unit {
  version?: number;
  id: ID;
  name: string;
  kind: 'Product' | 'Department' | 'Cost centre';
  legalEntity: string;
  leadId: ID;
  /** Fixed chart slot, so a unit keeps its colour whatever is filtered. */
  slot: number;
  invoicePrefix: string;
  brand: BrandProfile;
}

export interface Member {
  version?: number;
  photo?: string | null;
  id: ID;
  name: string;
  email: string;
  phone: string;
  title: string;
  department: string;
  accessRole: AccessRole;
  unitIds: 'all' | ID[];
  managerId: ID | null;
  location: string;
  availability: 'Available' | 'In a meeting' | 'Away' | 'On leave';
  startDate: string;
  status: 'active' | 'invited' | 'offboarded';
}

export interface Team {
  version?: number;
  id: ID;
  name: string;
  purpose: string;
  leadId: ID;
  memberIds: ID[];
  /** open: anyone can look in. private: a locked tile. hidden: not listed. */
  privacy: 'open' | 'private' | 'hidden';
  incomingShares: 'allow' | 'approval' | 'blocked';
}

export interface Announcement {
  id: ID;
  title: string;
  body: string;
  by: ID;
  at: string;
}

/* ----------------------------------------------------------------- finance */

export type AccountType =
  | 'asset'
  | 'liability'
  | 'equity'
  | 'revenue'
  | 'other_income'
  | 'direct_cost'
  | 'expense';

export type AccountGroup =
  | 'Bank and cash'
  | 'Balance sheet'
  | 'Revenue'
  | 'Refunds'
  | 'Grants and other income'
  | 'Capital and loans'
  | 'Held for others'
  | 'Direct costs'
  | 'Operating expenses';

export interface Account {
  version?: number;
  id: ID;
  code: string;
  name: string;
  type: AccountType;
  group: AccountGroup;
  currency?: Currency;
  isBank?: boolean;
  /** Opening balance in the account's own currency. */
  opening?: number;
  openingRate?: number;
  /** Off means it is kept for old entries and no longer offered. */
  active?: boolean;
}

/** Negative amounts are the opposite side, e.g. a fee netted off a receipt. */
export interface Split {
  accountId: ID;
  unitId: ID;
  amount: number;
  activityId?: ID;
  note?: string;
}

export interface Allocation {
  invoiceId: ID;
  amount: number;
}

export type TxStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'posted'
  | 'reconciled'
  | 'reversed'
  | 'rejected';

export type Channel = 'Bank transfer' | 'Cash' | 'Card' | 'Paystack' | 'Mobile money';

export interface Transaction {
  version?: number;
  expenseId?: ID;
  recurringId?: ID;
  id: ID;
  ref: string;
  kind: 'receipt' | 'payment' | 'transfer' | 'reversal';
  status: TxStatus;
  /** When the money actually moved. */
  occurredAt: string;
  postingDate: string;
  amount: number;
  currency: Currency;
  /** Rate to the base currency. Null means it is missing and blocks posting. */
  fxRate: number | null;
  fxSource?: string;
  bankAccountId: ID;
  toAccountId?: ID;
  channel: Channel;
  externalRef: string;
  customerId?: ID;
  counterparty: string;
  splits: Split[];
  allocations: Allocation[];
  evidence: string[];
  memo: string;
  createdBy: ID;
  approvedBy?: ID;
  reversalOf?: ID;
  reversedBy?: ID;
  reason?: string;
  receiptNo?: string;
  history: HistoryItem[];
}

export interface InvoiceLine {
  description: string;
  qty: number;
  unitPrice: number;
  discountPct: number;
  taxPct: number;
  accountId: ID;
}

export interface Invoice {
  version?: number;
  id: ID;
  number: string;
  unitId: ID;
  customerId: ID;
  issueDate: string;
  dueDate: string;
  status: 'draft' | 'approved' | 'issued' | 'void';
  currency: Currency;
  fxRate: number;
  lines: InvoiceLine[];
  /** term: revenue is deferred, then recognised monthly across the term. */
  recognition: 'immediate' | 'term';
  termStart?: string;
  termEnd?: string;
  notes: string;
  creditNotes: Array<{ id: ID; number: string; amount: number; date: string; reason: string }>;
  voidReason?: string;
  createdBy: ID;
  approvedBy?: ID;
  history: HistoryItem[];
}

export interface BankImport {
  version?: number;
  id: ID;
  fileName: string;
  accountId: ID;
  source: 'Bank CSV' | 'Paystack export';
  importedAt: string;
  by: ID;
  openingBalance: number;
  closingBalance: number;
  added: number;
  duplicates: number;
  rejected: number;
}

export interface BankRow {
  version?: number;
  id: ID;
  importId: ID;
  accountId: ID;
  date: string;
  narration: string;
  /** Signed: money in is positive. */
  amount: number;
  reference: string;
  fingerprint: string;
  status: 'unmatched' | 'matched' | 'excluded';
  txIds: ID[];
  payrollRunId?: ID;
  reason?: string;
}

export interface BudgetLine {
  accountId: ID;
  approved: number;
  reforecast?: number;
  /** The first figure that was approved. It never changes. */
  baseline?: number;
}

export interface BudgetVersion {
  number: number;
  reason: string;
  changedBy: ID;
  changedAt: string;
  approvedBy: ID | null;
  approvedAt: string | null;
  total: number;
}

export interface Budget {
  createdBy?: ID;
  /** A change to an approved budget, waiting for someone else. */
  waiting?: { changedBy: ID; reason: string; lines: BudgetLine[] };
  versions?: BudgetVersion[];
  projectId?: ID;
  id: ID;
  name: string;
  unitId: ID;
  quarter: QuarterId;
  ownerId: ID;
  fundingSource: string;
  status: 'draft' | 'approved';
  version: number;
  lines: BudgetLine[];
  history: HistoryItem[];
}

export interface ExpenseRequest {
  version?: number;
  projectId?: ID;
  decidedAt?: string;
  decision?: string;
  createdAt?: string;
  history?: HistoryItem[];
  id: ID;
  title: string;
  unitId: ID;
  accountId: ID;
  amount: number;
  vendor: string;
  neededBy: string;
  requestedBy: ID;
  status: 'requested' | 'approved' | 'rejected' | 'paid';
  reason: string;
  decidedBy?: ID;
  txId?: ID;
}

export interface RecurringExpense {
  version?: number;
  id: ID;
  vendor: string;
  amount: number;
  currency: Currency;
  cadence: 'Monthly' | 'Quarterly' | 'Yearly';
  nextDue: string;
  cancelBy: string;
  unitId: ID;
  accountId: ID;
  /** False once it was stopped. */
  active?: boolean;
}

export interface Compensation {
  id: ID;
  memberId: ID;
  workType: 'Employee' | 'Contractor';
  unitId: ID;
  rate: number;
  currency: Currency;
  frequency: 'Monthly' | 'Weekly' | 'Quarterly';
  effectiveFrom: string;
  active: boolean;
  history: HistoryItem[];
}

export interface PayrollPayment {
  id: ID;
  amount: number;
  paidAt: string;
  channel: Channel;
  reference: string;
  accountId: ID;
  recordedBy: ID;
  reversed?: boolean;
}

export interface PayrollLine {
  id: ID;
  memberId: ID;
  unitId: ID;
  base: number;
  allowance: number;
  bonus: number;
  reimbursement: number;
  deductions: number;
  approvedBy?: ID;
  payments: PayrollPayment[];
}

export interface PayrollRun {
  id: ID;
  /** "2026-12" */
  period: string;
  status: 'draft' | 'submitted' | 'approved';
  preparedBy: ID;
  lines: PayrollLine[];
  history: HistoryItem[];
}

/* -------------------------------------------------------------------- work */

export interface TicketTier {
  name: string;
  price: number;
  sold: number;
  complimentary: number;
  refunded: number;
  voided: number;
}

export interface Ticketing {
  /** platform: we earn a commission. own: the ticket money is ours. */
  model: 'platform' | 'own';
  tiers: TicketTier[];
  discounts: number;
  commission: number;
  processorFee: number;
  feeBorneBy: 'organizer' | 'platform';
  payoutSettled: number;
  settlementRef: string;
}

export interface Project {
  version?: number;
  id: ID;
  name: string;
  kind: 'Project' | 'Event' | 'Campaign' | 'Contract';
  unitId: ID;
  customerId?: ID;
  ownerId: ID;
  memberIds: ID[];
  start: string;
  end: string;
  status: 'Planned' | 'Active' | 'Done' | 'On hold';
  description: string;
  budget: number;
  ticketing?: Ticketing;
}

export type TaskStatus = 'Backlog' | 'Ready' | 'Doing' | 'Blocked' | 'Review' | 'Done';
export type Priority = 'Low' | 'Normal' | 'High' | 'Urgent';

export interface CheckItem {
  id: ID;
  title: string;
  done: boolean;
}

export interface Comment {
  id: ID;
  by: ID;
  at: string;
  body: string;
}

export interface WorkTask {
  version?: number;
  createdAt?: string;
  blockedReason?: string;
  id: ID;
  title: string;
  description: string;
  projectId?: ID;
  unitId: ID;
  assigneeId: ID;
  createdBy: ID;
  reviewerId?: ID;
  status: TaskStatus;
  priority: Priority;
  due: string;
  completedAt?: string;
  estimateHours: number;
  actualHours: number;
  dependsOn: ID[];
  subtasks: CheckItem[];
  acceptance: CheckItem[];
  comments: Comment[];
  goalId?: ID;
  source?: string;
  history: HistoryItem[];
}

export type GoalMeasure = 'number' | 'percent' | 'money' | 'days' | 'hours';

export interface Goal {
  version?: number;
  approvedBy?: ID;
  approvedAt?: string;
  /** What it said before each change. */
  changes?: Array<{ at: string; by: ID; reason: string; before: Record<string, unknown> }>;
  id: ID;
  quarter: QuarterId;
  title: string;
  level: 'Company' | 'Product' | 'Team';
  unitId: ID;
  ownerId: ID;
  measure: GoalMeasure;
  direction: 'increase' | 'decrease';
  baseline: number;
  target: number;
  actual: number | null;
  /** Share of the way there that still counts as partially achieved. */
  threshold: number;
  weight: number;
  priority: 'Must achieve' | 'Stretch';
  deadline: string;
  source: string;
  evidence: string[];
  taskIds: ID[];
  comment: string;
  history: HistoryItem[];
}

export type GoalOutcome =
  | 'achieved'
  | 'partial'
  | 'missed'
  | 'overdue'
  | 'not_measured'
  | 'on_track';

export interface ReviewSnapshot {
  /** The whole review as it was that day, when it was frozen here. */
  full?: unknown;
  quarter: QuarterId;
  frozenAt: string;
  frozenBy: ID;
  committed: number;
  achieved: number;
  successRate: number;
  weighted: number;
  outcomes: Array<{ goalId: ID; title: string; outcome: GoalOutcome; actual: number | null; target: number }>;
  revenue: number;
  operatingProfit: number;
  note: string;
}

/* --------------------------------------------------------------- customers */

export type Stage = 'Lead' | 'Contacted' | 'Demo' | 'Trial' | 'Active' | 'At risk' | 'Churned';

export interface Contact {
  id: ID;
  name: string;
  role: string;
  email: string;
  phone: string;
}

export interface Customer {
  version?: number;
  id: ID;
  name: string;
  legalName: string;
  type: 'Business' | 'Individual' | 'Person';
  unitId: ID;
  stage: Stage;
  location: string;
  contacts: Contact[];
  ownerId: ID;
  source: string;
  priority: Priority;
  tags: string[];
  plan: string;
  quantity: number;
  billingPeriod: string;
  renewalDate: string;
  lastContact: string;
  nextFollowUp: string;
  consent: boolean;
  lossReason?: string;
  notes: Comment[];
}

export type TicketStatus =
  | 'New'
  | 'Triaged'
  | 'In progress'
  | 'Waiting on customer'
  | 'Resolved'
  | 'Closed';

export interface TicketEntry extends Comment {
  kind: 'internal' | 'customer' | 'system';
}

export interface SupportTicket {
  id: ID;
  number: string;
  title: string;
  description: string;
  customerId: ID;
  unitId: ID;
  severity: 'Critical' | 'Major' | 'Minor';
  priority: Priority;
  category: string;
  assigneeId: ID;
  status: TicketStatus;
  createdAt: string;
  slaDue: string;
  firstResponseAt?: string;
  resolvedAt?: string;
  taskId?: ID;
  thread: TicketEntry[];
}

/* ---------------------------------------------------------------- messages */

export type AttachmentKind = 'file' | 'image' | 'video' | 'voice' | 'link' | 'sticker';

export interface Attachment {
  id: ID;
  kind: AttachmentKind;
  name: string;
  /** Bytes. */
  size?: number;
  /** Seconds. */
  duration?: number;
  /** Text we are allowed to search inside a document. */
  text?: string;
  /** Data URL of a small picture or a voice note recorded in this browser. */
  url?: string;
}

export interface ForwardedSnapshot {
  from: string;
  sharedBy: ID;
  note: string;
  items: Array<{ author: string; at: string; body: string; attachments: Attachment[]; redacted: boolean }>;
}

export interface Conversation {
  id: ID;
  kind: 'dm' | 'team';
  name: string;
  teamId?: ID;
  memberIds: ID[];
  /** Payroll, HR and finance rooms: nothing leaves them. */
  protected?: boolean;
}

export interface Message {
  id: ID;
  conversationId: ID;
  authorId: ID;
  at: string;
  body: string;
  parentId?: ID;
  attachments: Attachment[];
  reactions: Record<string, ID[]>;
  forwarded?: ForwardedSnapshot;
  pendingApproval?: boolean;
  editedAt?: string;
  previous?: string[];
  deleted?: boolean;
  pinned?: boolean;
  taskId?: ID;
}

/* --------------------------------------------------------------- documents */

export interface Cabinet {
  id: ID;
  name: string;
  parentId: ID | null;
  unitId?: ID;
  /** company: everyone. restricted: only the roles and people listed. */
  access: 'company' | 'restricted';
  roles: AccessRole[];
  memberIds: ID[];
}

export interface FileVersion {
  version: number;
  at: string;
  by: ID;
  size: number;
  note: string;
}

export interface FileDoc {
  id: ID;
  cabinetId: ID;
  title: string;
  format: 'PDF' | 'DOCX' | 'XLSX' | 'PNG' | 'CSV' | 'MP4' | 'PPTX';
  ownerId: ID;
  tags: string[];
  versions: FileVersion[];
  linked: Array<{ kind: 'customer' | 'task' | 'contract' | 'goal' | 'transaction'; id: ID }>;
  text: string;
  trashedAt?: string;
}

export interface Contract {
  id: ID;
  reference: string;
  title: string;
  type: 'Employee' | 'Customer' | 'Supplier' | 'Partner' | 'Other';
  counterparty: string;
  customerId?: ID;
  memberId?: ID;
  unitId: ID;
  ownerId: ID;
  status: 'Draft' | 'Under review' | 'Awaiting signatures' | 'Active' | 'Terminated' | 'Archived';
  signedDate?: string;
  effectiveDate: string;
  expiryDate: string;
  value: number;
  currency: Currency;
  signatories: Array<{ name: string; signedOn?: string }>;
  milestones: Array<{ label: string; amount: number; due: string; invoiceId?: ID }>;
  fileId?: ID;
  signingConfirmedBy?: ID;
  versions: HistoryItem[];
}

/* ------------------------------------------------------------ smart tables */

export type ColumnType =
  | 'text'
  | 'number'
  | 'currency'
  | 'date'
  | 'dropdown'
  | 'checkbox'
  | 'person'
  | 'customer'
  | 'formula';

export interface TableColumn {
  id: ID;
  name: string;
  type: ColumnType;
  options?: string[];
  /** Only for formula columns, e.g. "{Quantity} * {Unit cost}". */
  formula?: string;
  /** Highlight cells above this value. */
  highlightOver?: number;
}

export type CellValue = string | number | boolean | null;

export interface TableRow {
  id: ID;
  cells: Record<ID, CellValue>;
}

export interface SmartTable {
  id: ID;
  name: string;
  description: string;
  unitId: ID;
  columns: TableColumn[];
  rows: TableRow[];
  views: Array<{ id: ID; name: string; sortBy?: ID; desc?: boolean; groupBy?: ID; filter?: string }>;
  history: HistoryItem[];
}

/* ------------------------------------------------------- rules, audit, etc */

export type RuleTrigger =
  | 'task_overdue'
  | 'invoice_overdue'
  | 'renewal_upcoming'
  | 'contract_expiring'
  | 'sla_at_risk'
  | 'budget_threshold'
  | 'bank_unmatched';

export interface Rule {
  id: ID;
  name: string;
  trigger: RuleTrigger;
  /** Days, or percent for budgets. */
  value: number;
  unitId: 'all' | ID;
  action: 'notify_owner' | 'create_task';
  enabled: boolean;
  ownerId: ID;
  version: number;
}

export interface RuleRun {
  id: ID;
  ruleId: ID;
  at: string;
  by: ID;
  matched: number;
  created: number;
  skipped: number;
  /** Idempotency keys this run acted on. */
  keys: string[];
}

export interface AppNotification {
  id: ID;
  to: ID;
  title: string;
  body: string;
  at: string;
  read: boolean;
  link: string;
  /** Which rule raised it, so people can see why it exists. */
  ruleId?: ID;
}

export interface AuditEvent {
  id: ID;
  at: string;
  by: ID;
  action: string;
  object: string;
}

/* --------------------------------------------------- onboarding, resources */

export type OnboardingPhase = 'Before day 1' | 'Week 1' | 'Week 2' | 'First month';

export interface OnboardingTask {
  doneAt?: string;
  doneBy?: ID;
  id: ID;
  title: string;
  description: string;
  phase: OnboardingPhase;
  category: 'Documents' | 'Orientation' | 'Equipment' | 'Training';
  owner: 'HR' | 'IT' | 'Manager' | 'New hire';
  due: string;
  done: boolean;
}

export interface OnboardingPlan {
  memberId: ID;
  buddyId: ID;
  tasks: OnboardingTask[];
}

export interface Resource {
  id: ID;
  title: string;
  description: string;
  type: 'PDF' | 'Video' | 'Link' | 'Document';
  category: string;
  uploadedAt: string;
  uploadedBy: ID;
}

export interface SavedSearch {
  id: ID;
  by: ID;
  name: string;
  query: string;
}

/* ------------------------------------------------------------------ tenant */

export interface TenantData {
  org: Organization;
  units: Unit[];
  members: Member[];
  teams: Team[];
  announcements: Announcement[];
  accounts: Account[];
  transactions: Transaction[];
  invoices: Invoice[];
  bankImports: BankImport[];
  bankRows: BankRow[];
  budgets: Budget[];
  expenseRequests: ExpenseRequest[];
  recurring: RecurringExpense[];
  compensation: Compensation[];
  payrollRuns: PayrollRun[];
  projects: Project[];
  tasks: WorkTask[];
  goals: Goal[];
  reviews: ReviewSnapshot[];
  customers: Customer[];
  tickets: SupportTicket[];
  conversations: Conversation[];
  messages: Message[];
  cabinets: Cabinet[];
  files: FileDoc[];
  contracts: Contract[];
  tables: SmartTable[];
  rules: Rule[];
  ruleRuns: RuleRun[];
  notifications: AppNotification[];
  audit: AuditEvent[];
  onboarding: OnboardingPlan[];
  resources: Resource[];
  savedSearches: SavedSearch[];
}
