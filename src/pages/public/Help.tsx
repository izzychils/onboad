import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckSquare, ClipboardCheck, Contact, KeyRound, Mail, Rocket, Search, Users, Wallet } from 'lucide-react';
import { Fold } from '../../components/public/Accordion';
import { CtaPanel, PageHero, usePublicPage } from '../../components/public/Public';
import { EASE, Reveal } from '../../components/public/motion';
import { SUPPORT_EMAIL } from '../../components/public/site';

type Topic = 'start' | 'work' | 'approvals' | 'finance' | 'customers' | 'people' | 'account';

const TOPICS: Array<{ id: Topic; label: string; icon: React.ElementType }> = [
  { id: 'start', label: 'Getting started', icon: Rocket },
  { id: 'work', label: 'Work', icon: CheckSquare },
  { id: 'approvals', label: 'Approvals', icon: ClipboardCheck },
  { id: 'finance', label: 'Finance', icon: Wallet },
  { id: 'customers', label: 'Customers', icon: Contact },
  { id: 'people', label: 'People', icon: Users },
  { id: 'account', label: 'Your account', icon: KeyRound },
];

interface Guide {
  id: string;
  topic: Topic;
  title: string;
  where: string;
  steps: string[];
  note?: string;
}

/* Menu and button names are written as they appear in the workspace. */
const GUIDES: Guide[] = [
  {
    id: 'create', topic: 'start', title: 'Create your company', where: 'Sign-up page',
    steps: ['Press Start free, then enter your name, work email, company and a password.', 'Open the email we send you and press the button in it. The link works for 24 hours.', 'You arrive in your new company as its owner, with the accounts and roles already in place.'],
    note: 'No email after a few minutes? Look in spam first. You can also ask for a new one from the sign-in page.',
  },
  {
    id: 'first-hour', topic: 'start', title: 'What to do in your first hour', where: 'Settings, People and Work',
    steps: ['In Settings, check the company name and the amount above which a payment needs two people.', 'Add a unit for each brand or department you want to see on its own.', 'Invite one person you work with every day.', 'Add the tasks you both have this week, with a date on each.'],
    note: 'Leave Finance for later if you like. It works on its own when you are ready.',
  },
  {
    id: 'invite', topic: 'people', title: 'Invite someone', where: 'More, then People',
    steps: ['Press Invite.', 'Enter their name, work email, job title and first day.', 'Choose their role. It decides which pages and figures they can see.', 'Keep “Create their onboarding checklist” on if they are new to the company.', 'Press Send invitation. They get an email with a button to join.'],
    note: 'Lost the email? Open the person and send the invitation again.',
  },
  {
    id: 'onboarding', topic: 'people', title: 'Follow someone’s first month', where: 'Work, then Onboarding',
    steps: ['Choose the person. You see their steps, from before day one to the end of the first month.', 'Each step belongs to the new person, their manager, IT or HR. Only the right people can tick it.', 'If a step is stuck, press the remind button. The person who has to do it gets an email.'],
    note: 'If their first day moves, change it on their profile. The open steps move with it.',
  },
  {
    id: 'role', topic: 'people', title: 'Change what someone can see', where: 'More, then People',
    steps: ['Open the person.', 'Press Change role and pick the new one. It applies straight away.', 'To keep them to one brand, choose the units they may see on the same page.'],
  },
  {
    id: 'leaver', topic: 'people', title: 'When someone leaves', where: 'More, then People',
    steps: ['Open the person and press Offboard.', 'Read who takes over their open tasks, customers, projects and goals.', 'Write why they are leaving and confirm. Their access ends at once, and everything they did stays on record.'],
  },
  {
    id: 'task', topic: 'work', title: 'Give someone a task', where: 'Work, then Tasks',
    steps: ['Press New task.', 'Write what has to be done, then choose one owner and a date.', 'Add smaller steps inside it if the work has several parts.', 'Move it across the board as it goes: Backlog, Ready, Doing, Blocked, Review and Done.'],
    note: 'Choose a reviewer when someone should check the work. The owner then presses Send for review instead of finishing it alone.',
  },
  {
    id: 'project', topic: 'work', title: 'Start a project', where: 'Work, then Projects',
    steps: ['Press New project and give it an owner, an end date and a customer if there is one.', 'Open it and press Add a task for each piece of work.', 'The project page shows how much is done, what is late and who is on it.'],
  },
  {
    id: 'goal', topic: 'work', title: 'Set a goal for the quarter', where: 'Work, then Goals',
    steps: ['Press New goal and say what you want to reach and by how much.', 'Give it an owner, a deadline and a weight from 1 to 10, so the important goals count for more.', 'Update the number as you go. Goals that fall behind also show on Home.'],
  },
  {
    id: 'review', topic: 'work', title: 'Close the quarter with a review', where: 'Work, then Quarterly review',
    steps: ['Read the misses first. Each one shows the reason its owner wrote.', 'Compare the budget with what was spent.', 'When everyone agrees, press Freeze for good.'],
    note: 'After freezing, the results never change, even if a task is edited later.',
  },
  {
    id: 'approve', topic: 'approvals', title: 'Approve or send something back', where: 'Home, then Approvals',
    steps: ['Open the list. It holds payments, expenses, budgets and finished work that need your decision.', 'Open an item to read the reason and see who asked.', 'Approve it, or send it back with a short note.'],
    note: 'Your own requests never appear in your list. Someone else has to decide those.',
  },
  {
    id: 'limit', topic: 'approvals', title: 'Set when a payment needs two people', where: 'More, then Settings',
    steps: ['Find “Second approval above, in naira”.', 'Enter the amount and save.', 'From then on, a payment above it waits until a second person approves it.'],
    note: 'A new company starts at ₦2,500,000.',
  },
  {
    id: 'expense', topic: 'approvals', title: 'Ask before you spend', where: 'Finance, then Expense requests',
    steps: ['Press Ask for something.', 'Say what it is, how much it costs, when you need it and why.', 'Press Send request. You can follow it on the same page.', 'After it is paid, finance records the payment on the request.'],
    note: 'Everyone can do this, also people who cannot see the rest of Finance.',
  },
  {
    id: 'invoice', topic: 'finance', title: 'Send an invoice and record the payment', where: 'Finance, then Invoices',
    steps: ['Press New invoice, choose the customer and add the lines.', 'Press Issue. The invoice gets its number and can no longer be edited.', 'Press Open the PDF and send it to your customer yourself.', 'When the money arrives, press Record payment. Part payments are fine.', 'A receipt appears under Receipts once the payment is posted.'],
    note: 'Onboad does not email invoices to customers for you yet.',
  },
  {
    id: 'term', topic: 'finance', title: 'Bill many customers at once', where: 'Finance, then Invoices',
    steps: ['Press Invoice a term.', 'Choose the customers. The quantity saved on each one, such as pupils or seats, fills in the amount.', 'Check the list, then create the invoices together.'],
    note: 'Made for schools, and useful for anyone who bills the same thing to many customers.',
  },
  {
    id: 'bank', topic: 'finance', title: 'Bring in a bank statement', where: 'Finance, then Import',
    steps: ['Download your statement from the bank as a CSV file.', 'Choose the account and drop the file in. It can be up to 10 MB.', 'Say which column holds the date, the text and the amount. Onboad remembers it for that account.', 'Press Check the lines. Lines you brought in before are marked, and lines it cannot read are listed.', 'Bring in the rest.'],
    note: 'Dates are read day first, so 05/12/2026 is 5 December. Our template library has a file in the right layout.',
  },
  {
    id: 'match', topic: 'finance', title: 'Match the bank with your books', where: 'Finance, then Bank matching',
    steps: ['Choose a bank line. Onboad shows the records that look like it, and says why.', 'Press Match if one is right.', 'If nothing is there, press Record it now.', 'If it does not belong in your books, press Leave it out and write the reason.'],
    note: 'Onboad only suggests. A person always decides.',
  },
  {
    id: 'mistake', topic: 'finance', title: 'Correct a payment that is already posted', where: 'Finance, then Transactions',
    steps: ['Open the transaction and press Reverse.', 'Write the reason. Onboad adds the opposite entry, dated today.', 'Record the right one.'],
    note: 'Posted money is never edited or deleted, so both sides always stay visible.',
  },
  {
    id: 'budget', topic: 'finance', title: 'Plan a budget', where: 'Finance, then Budgets',
    steps: ['Press New budget and choose the unit or project it is for.', 'Add a line for each category with its amount.', 'Press Save budget. Someone else approves it before it counts.', 'After that you see what is spent, promised and left.'],
    note: 'Changing an approved budget makes a new version with a reason. The old one stays.',
  },
  {
    id: 'close', topic: 'finance', title: 'Close a quarter in the books', where: 'More, then Settings',
    steps: ['Find “Closing a quarter” and press Check and close.', 'Sort out anything the check lists, such as payments still waiting.', 'Confirm. Nothing in that quarter can be posted or changed after this.'],
  },
  {
    id: 'customer', topic: 'customers', title: 'Add a customer and follow up', where: 'More, then Customers',
    steps: ['Press New customer and enter who they are and who looks after them.', 'Set the stage: Lead, Contacted, Demo, Trial, Active, At risk or Churned.', 'Set the next follow-up date. It shows on Home when the day comes.', 'Open the customer to see their contacts, projects, invoices and statement.'],
    note: 'Onboad warns you when a new name looks like a customer you already have.',
  },
  {
    id: 'download', topic: 'finance', title: 'Download your data', where: 'Statements, Customers and Team reports',
    steps: ['On Customers and Team reports, press CSV.', 'For the books, open Finance, then Statements, and choose the Downloads tab.', 'Each file opens in Excel or any accounting tool.'],
    note: 'Your role must allow it. Each download is noted in the audit trail.',
  },
  {
    id: 'password', topic: 'account', title: 'I forgot my password', where: 'Sign-in page',
    steps: ['Press the forgotten password link and enter your work email.', 'Open the email and choose a new password. The link works for 30 minutes.'],
    note: 'If no email comes, check that you used the address you were invited with.',
  },
  {
    id: 'two-step', topic: 'account', title: 'Turn on two-step sign-in', where: 'Your account, then Security',
    steps: ['Press Turn it on and enter your password.', 'Scan the picture with an authenticator app on your phone.', 'Type the code the app shows.', 'Save the ten recovery codes somewhere safe. They are shown only once.'],
    note: 'Lost your phone? Each recovery code lets you in once.',
  },
  {
    id: 'app', topic: 'account', title: 'Put Onboad on your phone or computer', where: 'Bottom of the menu, or More on a phone',
    steps: ['Press Get the app.', 'Say yes when the browser asks. On an iPhone, follow the three steps it shows.', 'Open Onboad from your home screen or your other apps.'],
    note: 'The app opens your workspace. Your company’s records are never kept on the device.',
  },
];

const Help: React.FC = () => {
  usePublicPage('Help centre | Onboad', 'Step by step answers for tasks, approvals, invoices, bank matching, customers, people and your account in Onboad.');
  const { hash } = useLocation();
  const [text, setText] = useState('');
  const [topic, setTopic] = useState<Topic | 'all'>('all');
  // Opened from the start, so nothing above it closes while the page scrolls there.
  const [open, setOpen] = useState<string | null>(() => GUIDES.find((g) => `#${g.id}` === hash)?.id ?? 'create');

  // A link such as /help#bank opens that answer.
  useEffect(() => {
    const id = hash.slice(1);
    if (!GUIDES.some((g) => g.id === id)) return;
    setText('');
    setTopic('all');
    setOpen(id);
  }, [hash]);

  const found = useMemo(() => {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return GUIDES.filter((g) => {
      const all = [g.title, g.where, g.note ?? '', ...g.steps].join(' ').toLowerCase();
      return words.every((w) => all.includes(w));
    });
  }, [text]);
  const shown = topic === 'all' ? found : found.filter((g) => g.topic === topic);
  const groups = TOPICS.map((t) => ({ ...t, guides: shown.filter((g) => g.topic === t.id) })).filter((g) => g.guides.length > 0);

  return (
    <>
      <PageHero eyebrow="Help centre" title="How can we help?" lead="Short answers with the exact buttons to press. Start typing, or pick a topic.">
        <label className="pg-search">
          <Search size={20} aria-hidden />
          <span className="lp-sr">Search the help centre</span>
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Try “invoice” or “invite”" />
          <span className="pg-search-count" aria-live="polite">{text ? `${shown.length} found` : `${GUIDES.length} answers`}</span>
        </label>
      </PageHero>

      <section className="pg-section">
        <div className="pg-chips" role="group" aria-label="Topics">
          {[{ id: 'all' as const, label: 'Everything', icon: undefined }, ...TOPICS].map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className={`pg-chip ${topic === id ? 'is-on' : ''}`} aria-pressed={topic === id} onClick={() => setTopic(id)}>
              {topic === id && <motion.span layoutId="help-topic" className="pg-chip-fill" transition={{ duration: 0.35, ease: EASE }} />}
              {Icon && <Icon size={15} aria-hidden />}
              <span>{label}</span>
              <em>{id === 'all' ? found.length : found.filter((g) => g.topic === id).length}</em>
            </button>
          ))}
        </div>

        <AnimatePresence mode="popLayout" initial={false}>
          {groups.map((group) => (
            <motion.div key={group.id} layout="position" className="pg-help-group" initial={{ y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
              <h2><group.icon size={19} aria-hidden />{group.label}</h2>
              <div className="pg-folds">
                {group.guides.map((g) => (
                  <Fold key={g.id} id={g.id} title={g.title} note={g.where} open={open === g.id} onToggle={() => setOpen(open === g.id ? null : g.id)}>
                    <ol className="pg-steps">{g.steps.map((step) => <li key={step}>{step}</li>)}</ol>
                    {g.note && <p className="pg-tip">{g.note}</p>}
                  </Fold>
                ))}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {groups.length === 0 && (
          <div className="pg-empty">
            <strong>Nothing matches that yet</strong>
            <p>Try one simple word, or ask us and we will write the answer.</p>
            <button type="button" className="btn-glass" onClick={() => { setText(''); setTopic('all'); }}>Show every answer</button>
          </div>
        )}
      </section>

      <section className="pg-section">
        <Reveal className="pg-band">
          <span className="step-icon"><Mail size={22} aria-hidden /></span>
          <div>
            <h2>Still stuck?</h2>
            <p>Write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and say which page you were on and what you expected. Never send a password or a sign-in code.</p>
          </div>
          <Link to="/contact" className="btn-ink">Contact us</Link>
        </Reveal>
      </section>

      <CtaPanel title="The quickest way to learn it is to open it" text="Create a workspace and try one task, one approval and one invoice." second={{ label: 'See the templates', to: '/templates' }} />
    </>
  );
};

export default Help;
