import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Briefcase, CalendarHeart, CheckCircle2, GraduationCap, Store, TrendingUp, UserPlus, Users, Wallet } from 'lucide-react';
import { CtaPanel, PageHero, usePublicPage } from '../../components/public/Public';
import { EASE, Reveal } from '../../components/public/motion';

interface Role {
  id: string;
  label: string;
  icon: React.ElementType;
  title: string;
  text: string;
  week: Array<[day: string, title: string, text: string]>;
  uses: string[];
}

const ROLES: Role[] = [
  {
    id: 'owner', label: 'Owner', icon: TrendingUp, title: 'You want the truth without asking ten people',
    text: 'You open Home and see the cash, what is owed to you, the goals that are behind and the decisions only you can make.',
    week: [
      ['Mon', 'Read Home', 'Cash in the bank, revenue, profit and overdue invoices sit at the top, from the same books finance uses.'],
      ['Tue', 'Decide', 'A large payment and a budget change are waiting. You read the reason and approve, or send them back.'],
      ['Wed', 'Look at the goals', 'One goal has fallen behind. You open it and see its owner, its latest number and the note they left.'],
      ['Thu', 'Compare the brands', 'Pick one unit to see it on its own, or look at the whole company.'],
      ['Fri', 'Prepare the quarter', 'The review shows the misses first, with reasons. After the meeting you freeze it for good.'],
    ],
    uses: ['Home and approvals', 'Goals and quarterly review', 'Finance overview', 'Roles and audit trail'],
  },
  {
    id: 'finance', label: 'Finance', icon: Wallet, title: 'You want books that explain themselves',
    text: 'Every figure opens to show what is behind it, and nobody can quietly change last month.',
    week: [
      ['Mon', 'Bring in the bank file', 'Drop in the CSV. Lines you had before are marked, and lines that cannot be read are listed.'],
      ['Tue', 'Match the lines', 'Onboad suggests a record for each line and says why. You press Match, or record what is missing.'],
      ['Wed', 'Bill customers', 'Issue the week’s invoices, or bill a whole term in one go. Each brand has its own numbers.'],
      ['Thu', 'Record what came in', 'Part payments are fine. The invoice shows what is left and how late it is.'],
      ['Fri', 'Check the statements', 'Profit and loss, balance sheet, cash flow and trial balance are ready to open or download.'],
    ],
    uses: ['Bank import and matching', 'Invoices and receipts', 'Budgets and expense requests', 'Statements and closing a quarter'],
  },
  {
    id: 'leads', label: 'Team lead', icon: Users, title: 'You want to know what is stuck before Friday',
    text: 'The board shows who has what. You spend your time helping, and much less of it asking for updates.',
    week: [
      ['Mon', 'Plan on the board', 'Move work into Ready. Give each task one owner, a date and someone to review it.'],
      ['Tue', 'Clear a blocker', 'A task sits in Blocked. The comments say what is needed, so you make the call.'],
      ['Wed', 'Review finished work', 'Work sent for review waits in your approvals. You accept it, or send it back with a note.'],
      ['Thu', 'Check the project', 'The project page shows how much is done, what is late and how the budget looks.'],
      ['Fri', 'Balance the load', 'Team reports show who finished on time and who has too much on, before you plan next week.'],
    ],
    uses: ['Tasks and projects', 'Calendar', 'Goals', 'Team reports'],
  },
  {
    id: 'people', label: 'HR and new people', icon: UserPlus, title: 'You want day one to feel ready',
    text: 'One invitation makes the plan. HR, IT, the manager and the new person each see only their own steps.',
    week: [
      ['Mon', 'Invite', 'Enter their name, role and first day. Twelve steps appear, dated from that day.'],
      ['Tue', 'Get things ready', 'IT sees the laptop and the accounts. HR sees the contract and the tax forms.'],
      ['Wed', 'Remind one person', 'One step is stuck. Press the button, and the person holding it gets an email.'],
      ['Thu', 'Say hello', 'The new person signs in, finds their buddy and knows what to read first.'],
      ['Fri', 'See how it went', 'A progress ring shows how far each new person is, without asking them.'],
    ],
    uses: ['Invitations and roles', 'Onboarding', 'Directory, teams and org chart', 'Offboarding'],
  },
];

const FITS = [
  { icon: GraduationCap, title: 'Schools and education', text: 'Save the number of pupils on each customer, then bill a whole term at once. The income is spread over the months it belongs to.' },
  { icon: CalendarHeart, title: 'Events', text: 'Make each event a project with its own budget. Plan the work backwards from the date, and see what is still unpaid.' },
  { icon: Briefcase, title: 'Agencies and services', text: 'Keep the customer, the project and the invoice together, so the work and the money never drift apart.' },
  { icon: Store, title: 'Companies with several brands', text: 'Each brand is a unit with its own logo and invoice numbers. The company still has one set of books.' },
];

const Week: React.FC<{ role: Role }> = ({ role }) => (
  <motion.div key={role.id} initial={{ y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.28, ease: EASE }}>
    <h2>{role.title}</h2>
    <p className="pg-week-lead">{role.text}</p>
    <ol className="pg-week">
      <motion.span className="pg-week-line" aria-hidden initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 1.1, ease: EASE }} />
      {role.week.map(([day, title, text], i) => (
        <motion.li key={day} initial={{ x: 22 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.12 + i * 0.1, duration: 0.45, ease: EASE }}>
          <span className="pg-week-day">{day}</span>
          <div><strong>{title}</strong><p>{text}</p></div>
        </motion.li>
      ))}
    </ol>
    <div className="pg-uses">
      <span>Uses most</span>
      <ul>{role.uses.map((use) => <li key={use}><CheckCircle2 size={15} aria-hidden />{use}</li>)}</ul>
    </div>
  </motion.div>
);

const UseCases: React.FC = () => {
  usePublicPage('Use cases | Onboad', 'What a normal week in Onboad looks like for an owner, a finance team, a team lead and a new person.');
  const { hash } = useLocation();
  const go = useNavigate();
  const [id, setId] = useState(ROLES[0].id);
  const role = ROLES.find((r) => r.id === id) ?? ROLES[0];

  // The menu links to one role, such as /use-cases#finance.
  useEffect(() => {
    const wanted = hash.slice(1);
    if (!ROLES.some((r) => r.id === wanted)) return;
    setId(wanted);
    document.getElementById('week')?.scrollIntoView({ block: 'start' });
  }, [hash]);

  return (
    <>
      <PageHero eyebrow="Use cases" title="A normal week in Onboad" lead="These are examples we wrote to show how the product is used, not reviews. Choose the person who sounds most like you." />

      <section id="week" className="pg-section">
        <div className="pg-week-grid">
          <div className="pg-tabs" role="group" aria-label="Choose a role">
            {ROLES.map((r) => (
              <button key={r.id} type="button" className={r.id === id ? 'is-on' : ''} aria-pressed={r.id === id} onClick={() => { setId(r.id); if (hash) go({ hash: '' }, { replace: true, preventScrollReset: true }); }}>
                {r.id === id && <motion.span layoutId="use-role" className="pg-tab-fill" transition={{ duration: 0.4, ease: EASE }} />}
                <r.icon size={18} aria-hidden /><span>{r.label}</span>
              </button>
            ))}
          </div>
          <div className="pg-week-panel"><AnimatePresence mode="wait" initial={false}><Week key={role.id} role={role} /></AnimatePresence></div>
        </div>
      </section>

      <section className="pg-section">
        <Reveal className="section-header">
          <p className="section-eyebrow">Good fits</p>
          <h2>Where Onboad helps most</h2>
          <p className="section-sub">Any company with a team and customers can use it. These four get something extra.</p>
        </Reveal>
        <div className="pg-grid is-two">
          {FITS.map((fit, i) => (
            <Reveal key={fit.title} from={i % 2 ? 'right' : 'left'} delay={(i % 2) * 0.08} className="pain-card">
              <span className="pain-icon"><fit.icon size={18} aria-hidden /></span>
              <h3>{fit.title}</h3>
              <p>{fit.text}</p>
            </Reveal>
          ))}
        </div>
        <p className="lp-more"><Link to="/templates">Take a ready plan from the template library<ArrowRight size={16} aria-hidden /></Link></p>
      </section>

      <CtaPanel tag="Your first Monday" title="See what your own week looks like" text="Create a workspace, add this week’s work and open Home on Monday morning." />
    </>
  );
};

export default UseCases;
