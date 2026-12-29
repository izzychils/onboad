import type { Permission } from './access';
import { SAMPLE } from './api/client';

/**
 * Pages whose part of the backend is not built yet. On a real company they say
 * so, and never show example records. The sample site still shows them in full.
 *
 * When the backend covers a page, connect it and delete its line here. The menu,
 * the New button and search follow this list by themselves.
 */
export interface Later {
  title: string;
  /** Ends the sentence "We are still building this page. It will ..." */
  will: string;
  /** What does the job until then, if anything does. */
  now?: { text: string; label: string; to: string; need?: Permission[] };
}

export const LATER: Record<string, Later> = {
  messages: {
    title: 'Messages', will: 'hold team rooms and direct messages.',
    now: { text: 'Until then, People shows how to reach everyone.', label: 'Open People', to: 'people' },
  },
  'finance/activities': {
    title: 'Activity profit', will: 'show what each event or campaign really earned.',
    now: { text: 'Until then, the finance overview shows profit for each unit.', label: 'Open the overview', to: 'finance', need: ['finance.overview'] },
  },
  'finance/payroll': {
    title: 'Payroll', will: 'hold pay records and let you prepare, approve and record each month.',
    now: { text: 'Until then, you can record salaries you have paid as transactions.', label: 'Open transactions', to: 'finance/transactions', need: ['finance.record'] },
  },
  'finance/my-pay': { title: 'My pay', will: 'hold your payslips. Until then, ask whoever pays you for a copy.' },
  support: {
    title: 'Support', will: 'track every problem a customer reports, with a deadline for each.',
    now: { text: 'Until then, a task can make sure someone follows up.', label: 'Open tasks', to: 'work/tasks' },
  },
  documents: { title: 'Documents', will: 'keep company files in cabinets, with old versions and control over who can open them.' },
  contracts: {
    title: 'Contracts', will: 'keep every agreement with its value, signatures and end date.',
    now: { text: 'Until then, you can keep renewal dates on each customer.', label: 'Open customers', to: 'customers', need: ['customers.view'] },
  },
  tables: { title: 'Smart tables', will: 'let you design your own tables, with formulas and CSV files.' },
  resources: { title: 'Resource library', will: 'hold guides, templates and training for the whole company.' },
  rules: {
    title: 'Rules', will: 'remind people by itself when something is late or about to end.',
    now: { text: 'Until then, Home shows what needs you today.', label: 'Open Home', to: 'home' },
  },
  search: { title: 'Search', will: 'look through chats, files and contracts too. The search box at the top already finds people, tasks, customers, projects, invoices and transactions.' },
};

/** Finds the line for a page such as "documents/:cabinetId" or "support?new=1". */
const find = (path: string): Later | undefined => LATER[path] ?? Object.entries(LATER).find(([root]) => path.startsWith(`${root}/`) || path.startsWith(`${root}?`))?.[1];

/** On a real company: what to say instead of the page. */
export const laterFor = (path: string): Later | undefined => (SAMPLE ? undefined : find(path));

/** On the sample site: the page reads the sample company directly. */
export const isSample = (path: string): boolean => SAMPLE && Boolean(find(path));
