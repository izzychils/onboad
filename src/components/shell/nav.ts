import type { ElementType } from 'react';
import {
  Banknote, BarChart3, BookOpen, BookText, Calendar, CheckSquare, ClipboardCheck, Contact, FileSignature, FolderKanban, FolderOpen, Home, Landmark, LayoutGrid,
  LifeBuoy, ListChecks, MessageCircle, PieChart, Receipt, Repeat, Scale, Settings, Sun, Table2, Target, Ticket, Upload, Users, Users2, Wallet, Wand2,
} from 'lucide-react';
import type { Can, Permission } from '../../lib/access';
import { laterFor } from '../../lib/later';

export interface NavLeaf {
  path: string;
  label: string;
  icon: ElementType;
  /** Any one of these is enough. Left out: everyone. */
  need?: Permission[];
}

export interface NavGroup {
  id: string;
  label: string;
  icon: ElementType;
  children: NavLeaf[];
}

/** The five primary destinations, the same five on a desktop and on a phone. */
export const NAV: NavGroup[] = [
  {
    id: 'home', label: 'Home', icon: Home,
    children: [
      { path: 'home', label: 'Today', icon: Sun },
      { path: 'home/approvals', label: 'Approvals', icon: ClipboardCheck },
    ],
  },
  {
    id: 'work', label: 'Work', icon: CheckSquare,
    children: [
      { path: 'work/tasks', label: 'Tasks', icon: CheckSquare },
      { path: 'work/projects', label: 'Projects', icon: FolderKanban },
      { path: 'work/calendar', label: 'Calendar', icon: Calendar },
      { path: 'work/goals', label: 'Goals', icon: Target },
      { path: 'work/review', label: 'Quarterly review', icon: PieChart },
      { path: 'work/onboarding', label: 'Onboarding', icon: ListChecks },
    ],
  },
  { id: 'messages', label: 'Messages', icon: MessageCircle, children: [{ path: 'messages', label: 'Messages', icon: MessageCircle }] },
  {
    id: 'finance', label: 'Finance', icon: Wallet,
    children: [
      { path: 'finance', label: 'Overview', icon: BarChart3, need: ['finance.overview'] },
      { path: 'finance/transactions', label: 'Transactions', icon: Repeat, need: ['ledger.view'] },
      { path: 'finance/accounts', label: 'Accounts', icon: BookText, need: ['ledger.view'] },
      { path: 'finance/reconciliation', label: 'Bank matching', icon: Landmark, need: ['ledger.view'] },
      { path: 'finance/import', label: 'Import', icon: Upload, need: ['finance.import'] },
      { path: 'finance/invoices', label: 'Invoices', icon: Receipt, need: ['invoice.view'] },
      { path: 'finance/receipts', label: 'Receipts', icon: Receipt, need: ['ledger.view', 'invoice.view'] },
      { path: 'finance/budgets', label: 'Budgets', icon: PieChart, need: ['budget.view'] },
      { path: 'finance/expenses', label: 'Expense requests', icon: Banknote },
      { path: 'finance/activities', label: 'Activity profit', icon: Ticket, need: ['finance.overview'] },
      { path: 'finance/payroll', label: 'Payroll', icon: Users, need: ['payroll.view'] },
      { path: 'finance/my-pay', label: 'My pay', icon: Wallet },
      { path: 'finance/reports', label: 'Statements', icon: Scale, need: ['reports.finance'] },
    ],
  },
  {
    id: 'more', label: 'More', icon: LayoutGrid,
    children: [
      { path: 'customers', label: 'Customers', icon: Contact, need: ['customers.view'] },
      { path: 'support', label: 'Support', icon: LifeBuoy, need: ['support.view'] },
      { path: 'people', label: 'People', icon: Users2 },
      { path: 'documents', label: 'Documents', icon: FolderOpen },
      { path: 'contracts', label: 'Contracts', icon: FileSignature, need: ['contracts.view'] },
      { path: 'tables', label: 'Smart tables', icon: Table2, need: ['tables.view'] },
      { path: 'resources', label: 'Resource library', icon: BookOpen },
      { path: 'reports', label: 'Team reports', icon: BarChart3, need: ['reports.view'] },
      { path: 'rules', label: 'Rules', icon: Wand2, need: ['settings.view'] },
      { path: 'settings', label: 'Settings', icon: Settings, need: ['settings.view', 'audit.view'] },
    ],
  },
];

export const canSee = (leaf: NavLeaf, can: Can): boolean => !leaf.need || leaf.need.some(can);

/** What this role can open. Pages that are not ready yet come last in their group. */
export const navFor = (can: Can): NavGroup[] =>
  NAV.map((group) => {
    const seen = group.children.filter((leaf) => canSee(leaf, can));
    return { ...group, children: [...seen.filter((leaf) => !laterFor(leaf.path)), ...seen.filter((leaf) => laterFor(leaf.path))] };
  }).filter((group) => group.children.length > 0);

/** The most specific nav entry for a path such as "finance/invoices/i-3". */
export const leafFor = (path: string): NavLeaf | undefined =>
  NAV.flatMap((group) => group.children)
    .filter((leaf) => path === leaf.path || path.startsWith(`${leaf.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];

export const groupFor = (path: string): NavGroup | undefined => {
  const leaf = leafFor(path);
  return leaf && NAV.find((group) => group.children.includes(leaf));
};

export interface Creator {
  label: string;
  hint: string;
  to: string;
  icon: ElementType;
  need?: Permission[];
}

const CREATORS: Creator[] = [
  { label: 'Task', hint: 'Give someone a next step', to: 'work/tasks?new=1', icon: CheckSquare },
  { label: 'Message', hint: 'Start a direct message', to: 'messages?new=1', icon: MessageCircle },
  { label: 'Expense request', hint: 'Ask before you spend', to: 'finance/expenses?new=1', icon: Banknote },
  { label: 'Transaction', hint: 'Record money already moved', to: 'finance/transactions?new=1', icon: Repeat, need: ['finance.record'] },
  { label: 'Invoice', hint: 'Draft a bill for a customer', to: 'finance/invoices?new=1', icon: Receipt, need: ['invoice.manage'] },
  { label: 'Customer', hint: 'Add a lead or an account', to: 'customers?new=1', icon: Contact, need: ['customers.manage'] },
  { label: 'Support case', hint: 'Log a problem someone reported', to: 'support?new=1', icon: LifeBuoy, need: ['support.manage'] },
  { label: 'Goal', hint: 'Set a target for the quarter', to: 'work/goals?new=1', icon: Target, need: ['goals.manage'] },
  { label: 'Person', hint: 'Invite someone to the company', to: 'people?new=1', icon: Users2, need: ['people.manage'] },
];

/** What this role can start from the New button. */
export const creatorsFor = (can: Can): Creator[] => CREATORS.filter((item) => (!item.need || item.need.some(can)) && !laterFor(item.to));
