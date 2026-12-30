import { toCsv } from '../../lib/csv';

/* Plans people can copy. Everything here is general advice we wrote ourselves,
   except two that follow Onboad: the first month is the list a new person gets
   (see PLAN in data/seedPeople.ts), and the bank file is what Import reads. */

export interface Template {
  id: string;
  title: string;
  group: 'People' | 'Work' | 'Finance' | 'Customers';
  text: string;
  /** Where it fits in Onboad. */
  use: string;
  columns: string[];
  rows: string[][];
}

export const TEMPLATES: Template[] = [
  {
    id: 'first-month', group: 'People', title: 'A new person’s first month', text: 'Twelve steps that take someone from a signed contract to a clear plan for their first 90 days.',
    use: 'Onboad creates this list for you when you invite someone.',
    columns: ['Step', 'When', 'Who'],
    rows: [
      ['Sign contract and tax forms', 'Before day 1', 'HR'],
      ['Order laptop and accessories', 'Before day 1', 'IT'],
      ['Create email and sign-in accounts', 'Before day 1', 'IT'],
      ['Meet your onboarding buddy', 'Week 1', 'Manager'],
      ['Read the employee handbook', 'Week 1', 'New hire'],
      ['Finish security training', 'Week 1', 'New hire'],
      ['Ship a small first change', 'Week 1', 'New hire'],
      ['Learn the products', 'Week 2', 'New hire'],
      ['Shadow two customer calls', 'Week 2', 'Manager'],
      ['Complete compliance training', 'Week 2', 'New hire'],
      ['Agree your first 90 days', 'First month', 'Manager'],
      ['Give feedback on onboarding', 'First month', 'New hire'],
    ],
  },
  {
    id: 'leaver', group: 'People', title: 'When someone leaves', text: 'A calm handover, so work, access and equipment do not get forgotten.',
    use: 'Add these as tasks, then use Offboard on the person’s page.',
    columns: ['Step', 'When', 'Who'],
    rows: [
      ['Agree the last day in writing', 'Same week', 'HR'],
      ['List open work and who takes each piece', 'Two weeks before', 'Manager'],
      ['Introduce customers to the new contact', 'One week before', 'Leaver'],
      ['Collect laptop, cards and keys', 'Last day', 'IT'],
      ['End access to every tool', 'Last day', 'IT'],
      ['Settle final pay and leave', 'Last day', 'HR'],
      ['Have an honest leaving talk', 'Last week', 'HR'],
    ],
  },
  {
    id: 'weekly-meeting', group: 'Work', title: 'The 30-minute weekly meeting', text: 'Look at the facts first and spend the time on what is stuck.',
    use: 'Open the Tasks board and Goals while you talk.',
    columns: ['Minutes', 'Topic', 'Question to answer'],
    rows: [
      ['0 to 5', 'Goals', 'Which goal moved, and which did not?'],
      ['5 to 12', 'Late work', 'What is late, and what is the new date?'],
      ['12 to 22', 'Blocked work', 'What does each person need, and from whom?'],
      ['22 to 27', 'Customers', 'Who needs a call this week?'],
      ['27 to 30', 'Next steps', 'Who does what, and by when?'],
    ],
  },
  {
    id: 'quarter-goals', group: 'Work', title: 'Goals for a quarter', text: 'Four clear goals with a number, an owner and a weight from 1 to 10. Change the numbers to yours.',
    use: 'Add each row as a goal under Work, then Goals.',
    columns: ['Goal', 'From', 'To', 'Owner', 'Weight'],
    rows: [
      ['Paying customers', '20', '30', 'Sales lead', '10'],
      ['Customers who renew', '80%', '90%', 'Customer lead', '7'],
      ['Work finished on time', '70%', '85%', 'Operations', '5'],
      ['Overdue invoices, in naira', '3,000,000', '1,000,000', 'Finance', '5'],
    ],
  },
  {
    id: 'event', group: 'Work', title: 'Run an event', text: 'From picking the date to thanking your guests, in eight weeks.',
    use: 'Make a project, then add each row as a task.',
    columns: ['Task', 'When', 'Who'],
    rows: [
      ['Agree the goal, the date and the budget', '8 weeks before', 'Project owner'],
      ['Book the place and check power and internet', '7 weeks before', 'Operations'],
      ['Confirm speakers or performers', '6 weeks before', 'Programme lead'],
      ['Open registration', '5 weeks before', 'Marketing'],
      ['Order print, food and equipment', '3 weeks before', 'Operations'],
      ['Give every helper a job and a phone number', '1 week before', 'Project owner'],
      ['Walk through the whole day on site', '1 day before', 'Everyone'],
      ['Thank guests, pay suppliers, write down lessons', 'Within 1 week after', 'Project owner'],
    ],
  },
  {
    id: 'month-end', group: 'Finance', title: 'Month-end checklist', text: 'Ten checks that make the month’s figures ones you can trust.',
    use: 'Work through Finance in this order at the end of each month.',
    columns: ['Check', 'Where in Onboad'],
    rows: [
      ['Bring in the bank statement for every account', 'Finance, Import'],
      ['Match every bank line, or write why it is left out', 'Finance, Bank matching'],
      ['Post or send back everything still waiting', 'Home, Approvals'],
      ['Issue every invoice for work already done', 'Finance, Invoices'],
      ['Record part payments, then call the customers who are late', 'Finance, Invoices'],
      ['Check that approved expenses were paid', 'Finance, Expense requests'],
      ['Compare spending with the budget', 'Finance, Budgets'],
      ['Read the profit and loss and open anything odd', 'Finance, Statements'],
      ['Check that the trial balance adds up', 'Finance, Statements'],
      ['Tell the team what the month looked like', 'Your weekly meeting'],
    ],
  },
  {
    id: 'bank-file', group: 'Finance', title: 'Bank statement layout', text: 'If your bank only gives you a PDF, type the lines into this file. Onboad can read it as it is.',
    use: 'Bring it in under Finance, then Import. Dates are read day first.',
    columns: ['Trans Date', 'Narration', 'Debit', 'Credit', 'Reference'],
    rows: [
      ['01/12/2026', 'Example: money in from a customer', '', '150000.00', 'REF-001'],
      ['02/12/2026', 'Example: money out for stationery', '12400.00', '', 'REF-002'],
      ['03/12/2026', 'Example: bank charge', '52.50', '', 'REF-003'],
    ],
  },
  {
    id: 'expense', group: 'Finance', title: 'A request that gets a quick yes', text: 'The six things a person needs to know before they can approve spending.',
    use: 'Fill these in under Finance, then Expense requests.',
    columns: ['Question', 'Good example'],
    rows: [
      ['What is it?', 'Projector for school demos'],
      ['How much?', '₦185,000, one time'],
      ['Who do we pay?', 'The shop’s name, with their quote'],
      ['When do we need it?', 'Before the demos on 12 January'],
      ['Why?', 'Two demos a week, and schools rarely have a projector'],
      ['What if we say no?', 'We hire one each time, at ₦20,000 a day'],
    ],
  },
  {
    id: 'follow-up', group: 'Customers', title: 'Follow up with a new lead', text: 'Six friendly touches over a month, so nobody is forgotten and nobody is chased too hard.',
    use: 'Set the next follow-up date on the customer after each step.',
    columns: ['Day', 'What to do', 'Stage'],
    rows: [
      ['0', 'Reply the same day and ask one question about their problem', 'Lead'],
      ['2', 'Call, listen, and agree what a good result looks like', 'Contacted'],
      ['5', 'Show them only the parts they asked about', 'Demo'],
      ['7', 'Send a short summary with the price and the next step', 'Demo'],
      ['14', 'Check how the trial is going and remove one obstacle', 'Trial'],
      ['30', 'Ask for a yes or a no, and thank them either way', 'Trial'],
    ],
  },
];

export const csvOf = (t: Template): string => toCsv([t.columns, ...t.rows]);

/** With tabs between the columns, so it lands in a spreadsheet as a table. */
export const textOf = (t: Template): string => [t.columns, ...t.rows].map((row) => row.join('\t')).join('\n');
