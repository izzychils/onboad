import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight, Check, CheckSquare, ClipboardCheck, ClipboardList, Contact, FileBarChart, FileText, History, Hourglass, KeyRound, Lock,
  MessageSquare, Receipt, Rocket, Target, TrendingUp, Undo2, UserPlus, Users, Wallet,
} from 'lucide-react';
import { Fold } from '../components/public/Accordion';
import ProductTour from '../components/public/ProductTour';
import { CtaPanel, CursorTag, usePublicPage } from '../components/public/Public';
import { CountUp, EASE, Reveal, Rotating, useSteps } from '../components/public/motion';
import ServicesCarousel, { type Service } from '../components/ui/ServicesCarousel';
import StaggerCards, { type StackCard } from '../components/ui/StaggerCards';

/* Everything this page says is true of the product today. When a page inside
   the workspace changes, or one in lib/later.ts is finished, change it here too. */

const AREAS = [
  { label: 'Work', icon: CheckSquare, to: '/#show-work' },
  { label: 'Approvals', icon: ClipboardCheck, to: '/#show-approvals' },
  { label: 'Finance', icon: Wallet, to: '/#show-finance' },
  { label: 'Customers', icon: Contact, to: '/#show-customers' },
  { label: 'People', icon: Users, to: '/#show-people' },
];

const FACTS = [
  { value: 36, label: 'accounts ready in your books on day one' },
  { value: 12, label: 'steps planned for every new person' },
  { value: 9, label: 'roles, so people see only what they should' },
  { value: 2, label: 'people behind every payment above your limit' },
];

const TEAMS = ['MecurixTech', 'Rekraft', 'Iventverse', 'Schoolpaddi', 'Nextra'];

const CHAOS_BADGES = [
  { text: 'Who approved this?', className: 'badge-a' },
  { text: 'It is in the other chat', className: 'badge-b' },
  { text: 'Did they ever pay us?', className: 'badge-c' },
  { text: 'I thought you had it', className: 'badge-d' },
  { text: 'budget_v3_FINAL.xlsx', className: 'badge-e' },
];

const QUESTIONS = [
  { ask: 'Who has it?', text: 'Work is agreed in a chat, then nobody is sure whose it is' },
  { ask: 'Who said yes?', text: 'Money goes out, and the reason is in somebody’s inbox' },
  { ask: 'Which is right?', text: 'Three files show three different totals for one month' },
];

const CHIPS = ['Tasks', 'Goals', 'Approvals', 'Customers', 'Invoices', 'Budgets'];

const SERVICES: Service[] = [
  { number: '001', icon: CheckSquare, tone: 'slate', to: '/#show-work', title: 'Tasks & projects', description: 'A board or a list, whichever you like. Each task has one owner, a date, smaller steps and a person who checks it before it is done.' },
  { number: '002', icon: Target, tone: 'amber', to: '/#show-work', title: 'Goals & reviews', description: 'Set goals for the quarter and update them as you go. The review shows the misses first, with the reason, then keeps the result for good.' },
  { number: '003', icon: ClipboardCheck, tone: 'sky', to: '/#show-approvals', title: 'Approvals', description: 'Payments, expenses, budgets and finished work wait in one list. Nobody can approve their own request, and each yes is on record.' },
  { number: '004', icon: Wallet, tone: 'lilac', to: '/#show-finance', title: 'Finance', description: 'Invoices, receipts, budgets, bank matching and statements from one set of books. Naira first, with dollars, euros and pounds.' },
  { number: '005', icon: Contact, tone: 'mint', to: '/#show-customers', title: 'Customers', description: 'Follow each customer from the first call to the renewal. Their contacts, projects, invoices and statement sit on one page.' },
  { number: '006', icon: UserPlus, tone: 'rose', to: '/#show-people', title: 'People & onboarding', description: 'Invite someone and their first month is planned for them, from the contract and laptop to the first real piece of work.' },
];

const PAINS = [
  { icon: ClipboardList, title: 'The spreadsheet has copies', text: 'Everyone keeps their own version, so half the meeting goes on finding out which one is right.' },
  { icon: MessageSquare, title: 'Decisions live in chats', text: 'Someone said yes last month. Now you are scrolling to find out who, and what they said yes to.' },
  { icon: FileText, title: 'Reports are made by hand', text: 'Month end means copying numbers from five places, and hoping none of them changed on the way.' },
];

const FLOW = [
  { icon: Contact, title: 'A customer says yes', text: 'Move them to Active. Their contacts and history stay with them.' },
  { icon: CheckSquare, title: 'The work begins', text: 'Open a project for them, with an owner, dates and tasks.' },
  { icon: Receipt, title: 'You bill them', text: 'Issue an invoice with your own logo and send the PDF.' },
  { icon: Wallet, title: 'The money lands', text: 'Record the payment and match it with the bank line.' },
  { icon: FileBarChart, title: 'Reports are ready', text: 'Revenue, profit and what is still owed are already right.' },
];

const STEPS = [
  { icon: Rocket, title: 'Create your workspace', text: 'Enter your name, work email and company, then confirm the email. Your accounts, roles and first month plan are waiting inside.' },
  { icon: UserPlus, title: 'Invite your people', text: 'Add them by email and choose a role. The role decides what they see, so finance figures stay with the people who need them.' },
  { icon: TrendingUp, title: 'Run the week from Home', text: 'Everyone starts with their own list for the day. You see what is late, what needs a decision and how the money looks.' },
];

const ROLES: StackCard[] = [
  { name: 'HR', note: 'People and first months', text: 'I invite someone once. Their checklist appears, and I can remind the person who is holding up a step.' },
  { name: 'Finance', note: 'The books', text: 'I bring in the bank file, check the matches Onboad suggests, and close the quarter so nobody can change it.' },
  { name: 'Owner', note: 'The whole company', text: 'I open one page and see the cash, the goals that are behind, and the two decisions only I can make.' },
  { name: 'Team lead', note: 'Projects and goals', text: 'I see what is late and who has too much on. I do not have to ask everyone for an update first.' },
  { name: 'New person', note: 'Day one', text: 'I know what to do today, who my buddy is and who to ask. Nobody has to explain where things are.' },
];

const SAFE = [
  { icon: KeyRound, title: 'Two-step sign-in', text: 'Add a code from your phone on top of your password. You can see where you are signed in and end any session.' },
  { icon: Lock, title: 'Roles and units', text: 'Nine roles decide who sees what. If you run several brands, a person can be kept to only one of them.' },
  { icon: Users, title: 'A second pair of eyes', text: 'Set a limit. Any payment above it waits for a second person, and nobody can approve their own.' },
  { icon: Undo2, title: 'Nothing quietly disappears', text: 'Posted money is never deleted. A mistake is reversed with a reason, so you can always see both sides.' },
  { icon: History, title: 'A record of every change', text: 'The audit trail shows who did what and when, including every file that was downloaded.' },
  { icon: Wallet, title: 'Your money stays put', text: 'Onboad keeps records. It cannot take, hold or send money, and it never asks for your bank password.' },
];

const READY = ['Tasks', 'Projects', 'Calendar', 'Goals', 'Quarterly review', 'Approvals', 'Invoices', 'Receipts', 'Budgets', 'Expense requests', 'Bank import and matching', 'Financial statements', 'Customers', 'People and teams', 'Onboarding', 'Team reports', 'Roles and audit trail'];
const NEXT = ['Messages', 'Support tickets', 'Documents', 'Contracts', 'Payroll', 'Resource library', 'Your own tables', 'Automatic reminders'];

const FAQ: Array<[question: string, answer: React.ReactNode]> = [
  ['Is Onboad only for onboarding new people?', 'No. Onboarding is one part of it. Onboad also covers tasks, projects, goals, approvals, customers, invoices, budgets and your books.'],
  ['Does Onboad move money?', 'No. It keeps the records. You pay and get paid through your own bank, then record it here or bring in the bank file. Onboad never asks for your bank password.'],
  ['What does it cost to try?', <>Every new company starts with a free 14-day trial, and signing up does not ask for a card. To talk about what comes after, <Link to="/contact">write to us</Link>.</>],
  ['Can I bring in my bank statement?', 'Yes, as a CSV file of up to 10 MB. You tell Onboad which column is which, and it points out lines you have already brought in. Then it suggests a match for each line and you decide.'],
  ['We run more than one brand. Does that work?', 'Yes. Add each brand as a unit with its own name, logo and invoice numbers. Look at one unit on its own or at the whole company.'],
  ['Can one person belong to several companies?', 'Yes. They sign in once and choose the company they want to open. Their role can be different in each.'],
  ['Can I take my data out?', 'Yes. Transactions, invoices, customers and reports download as CSV files that open in Excel. Your role has to allow it, and each download is noted in the audit trail.'],
];

/** One customer, from the first yes to the report. Each stop lights up in turn. */
const Flow: React.FC = () => {
  const { ref, step, setStep } = useSteps(FLOW.length, 900);
  return (
    <div className="flow" ref={ref}>
      <p className="flow-title">Follow one customer through Onboad</p>
      <span className="flow-line" aria-hidden><motion.i animate={{ scaleX: step / (FLOW.length - 1) }} transition={{ duration: 0.8, ease: EASE }} /></span>
      <ol className="flow-steps">
        {FLOW.map((stop, i) => (
          <li key={stop.title} className={`flow-step ${i <= step ? 'is-on' : ''}`} onPointerEnter={() => setStep(i)}>
            <motion.span className="flow-icon" animate={{ scale: i === step ? 1.14 : 1 }} transition={{ type: 'spring', stiffness: 320, damping: 18 }}><stop.icon size={19} aria-hidden /></motion.span>
            <strong>{stop.title}</strong>
            <span>{stop.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
};

const Head: React.FC<{ eyebrow: string; title: string; text: string }> = ({ eyebrow, title, text }) => (
  <Reveal className="section-header">
    <p className="section-eyebrow">{eyebrow}</p>
    <h2>{title}</h2>
    <p className="section-sub">{text}</p>
  </Reveal>
);

const Landing: React.FC = () => {
  const [open, setOpen] = useState<number | null>(0);
  usePublicPage(
    'Onboad | Run your whole company from one place',
    'Onboad keeps your tasks, goals, approvals, customers, invoices, books and people in one workspace. Free for 14 days, no card needed.',
  );

  return (
    <>
      <header className="lp-hero">
        <div className="lp-hero-inner">
          <motion.p className="lp-hero-pill" initial={{ y: 18 }} animate={{ y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
            <i aria-hidden />One place for your <Rotating words={['tasks', 'goals', 'approvals', 'customers', 'invoices', 'people']} />
          </motion.p>

          <h1 className="lp-hero-title">
            {['Your whole company,', 'in one calm place'].map((line, i) => (
              <motion.span key={line} initial={{ y: 34 }} animate={{ y: 0 }} transition={{ duration: 0.7, delay: 0.06 + i * 0.1, ease: EASE }}>{line} </motion.span>
            ))}
          </h1>

          <motion.p className="lp-hero-sub" initial={{ y: 20 }} animate={{ y: 0 }} transition={{ duration: 0.6, delay: 0.22, ease: EASE }}>
            Onboad is where your team plans its work, gets decisions made, looks after customers and
            keeps the books. Everyone knows what to do today, and you always know where the company
            stands.
          </motion.p>

          <motion.div className="lp-hero-actions" initial={{ y: 20 }} animate={{ y: 0 }} transition={{ duration: 0.6, delay: 0.3, ease: EASE }}>
            <Link to="/sign-up" className="btn-ink">Start free<ArrowRight size={19} aria-hidden /></Link>
            <Link to="/#showcase" className="btn-glass">See how it looks</Link>
          </motion.div>

          <motion.p className="lp-hero-note" initial={{ y: 8 }} animate={{ y: 0 }} transition={{ duration: 0.6, delay: 0.36, ease: EASE }}>
            Free for 14 days. No card needed.
          </motion.p>

          <ul className="lp-areas" aria-label="What is inside">
            {AREAS.map((area, i) => (
              <motion.li key={area.label} initial={{ y: 22 }} animate={{ y: 0 }} transition={{ duration: 0.55, delay: 0.4 + i * 0.07, ease: EASE }}>
                <Link to={area.to}><area.icon size={16} aria-hidden />{area.label}</Link>
              </motion.li>
            ))}
          </ul>

          {/* Decoration only. On a desktop it sits in the side margins; on a
              phone the CSS gives it its own space so it never covers the words. */}
          <div className="hero-decor" aria-hidden>
            <CursorTag name="Amara · Owner" className="tag-amara" />
            <CursorTag name="Tobi · Finance" className="tag-tobi" />
            <CursorTag name="Elena · Team lead" className="tag-elena" />
            <CursorTag name="Sam · Day 1" className="tag-sam" />
            <div className="sticky-note">
              <span className="sticky-note-title">Today</span>
              <span className="sticky-note-line">✓ Budget approved</span>
              <span className="sticky-note-line">✓ Invoice paid</span>
              <span className="sticky-note-line">→ Call a customer</span>
            </div>
            <svg className="hero-squiggle" viewBox="0 0 220 90" fill="none">
              <path d="M4 70c34-58 62 22 96-18s58 34 112-38" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            </svg>
            <span className="hero-block" />
          </div>
        </div>
      </header>

      <section id="showcase" className="showcase-section" aria-label="A look inside Onboad">
        <ProductTour />
        <p className="showcase-note">A small picture of the real product. The company and its figures are made up.</p>
        <div className="stats-strip">
          {FACTS.map((fact, i) => (
            <Reveal key={fact.label} delay={i * 0.08} className="stat-cell">
              <strong><CountUp to={fact.value} /></strong>
              <span>{fact.label}</span>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="logos-section">
        <p className="logos-title">Trusted by</p>
        <div className="logos-row">{TEAMS.map((team, i) => <Reveal key={team} delay={i * 0.06}><span>{team}</span></Reveal>)}</div>
      </section>

      <section className="chaos-section">
        <div className="chaos-inner">
          <div className="chaos-decor" aria-hidden>
            {CHAOS_BADGES.map((badge) => <span key={badge.text} className={`chaos-badge ${badge.className}`}>{badge.text}</span>)}
          </div>
          <Reveal><h2 className="chaos-title">Most companies run<br />on “ask someone”.</h2></Reveal>
          <div className="chaos-stats">
            {QUESTIONS.map((item, i) => (
              <Reveal key={item.ask} delay={i * 0.12}>
                <strong>{item.ask}</strong>
                <p>{item.text}</p>
              </Reveal>
            ))}
          </div>
          <Reveal><h2 className="chaos-fix-title">Onboad keeps<br />the answer.</h2></Reveal>
        </div>
      </section>

      <section className="imagine-section">
        <motion.p className="imagine-text" initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.4 }} variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08 } } }}>
          Imagine all of your{' '}
          {CHIPS.map((chip, i) => (
            <React.Fragment key={chip}>
              {i === 3 && ' and '}
              <motion.span className="imagine-chip-wrap" variants={{ hidden: { y: 18, scale: 0.88 }, show: { y: 0, scale: 1, transition: { type: 'spring', stiffness: 300, damping: 17 } } }}><span className="imagine-chip">{chip}</span></motion.span>
            </React.Fragment>
          ))}{' '}
          in one connected place.
        </motion.p>
        <div className="imagine-cta">
          <Link to="/sign-up" className="btn-ink">Start free<ArrowRight size={18} aria-hidden /></Link>
          <span className="imagine-note">It takes about a minute</span>
        </div>
      </section>

      <section id="features" className="features-section">
        <div className="features-inner">
          <ServicesCarousel
            services={SERVICES}
            eyebrow="What is inside"
            title="Six parts that already know about each other."
            subtitle="Use one, or use them all. An invoice knows its customer, a task knows its project, and a report knows where every figure came from."
            bullets={['Every task has one owner and a date', 'Every payment has a record of who approved it', 'Every report opens to show what is behind it']}
          />
        </div>
      </section>

      <section className="pain-section">
        <div className="pain-inner">
          <Reveal className="pain-head"><h2>Your company grew.<br />Your tools stayed the same.</h2></Reveal>
          <div className="pain-grid">
            {PAINS.map((pain, i) => (
              <Reveal key={pain.title} delay={i * 0.12} className="pain-card">
                <span className="pain-icon"><pain.icon size={18} aria-hidden /></span>
                <h3>{pain.title}</h3>
                <p>{pain.text}</p>
              </Reveal>
            ))}
          </div>
          <svg className="pain-lines" viewBox="0 0 800 120" fill="none" aria-hidden>
            {['M120 0C120 70 400 40 400 120', 'M400 0v120', 'M680 0c0 70-280 40-280 120'].map((d, i) => (
              <motion.path key={d} d={d} stroke="currentColor" strokeWidth="1.5" initial={{ pathLength: 0.05 }} whileInView={{ pathLength: 1 }} viewport={{ once: true, margin: '0px 0px -80px' }} transition={{ duration: 1.1, delay: i * 0.15, ease: 'easeInOut' }} />
            ))}
          </svg>
          <Reveal className="meet-title">
            <h2>Meet Onboad.</h2>
            <p>One workspace for work, people and money</p>
            <span className="meet-sub">Because everything is in one place, one piece of work leads to the next, and the figures at the end are the same for everyone.</span>
          </Reveal>
          <Flow />
        </div>
      </section>

      <section id="how-it-works" className="steps-section">
        <div className="steps-inner">
          <Head eyebrow="How it works" title="Three steps to your first day" text="No installation and no long setup. You can start alone and bring the team in later." />
          <div className="steps-grid">
            {STEPS.map((step, i) => (
              <Reveal key={step.title} delay={i * 0.14} className="step-card">
                <span className="step-number" aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                <span className="step-icon"><step.icon size={24} aria-hidden /></span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="roles" className="testimonials-section">
        <Head eyebrow="Who it is for" title="A different page for each person" text="What someone sees depends on their role. Click a card to bring it forward." />
        <Reveal from="scale"><StaggerCards cards={ROLES} noun="role" /></Reveal>
        <p className="lp-more"><Link to="/use-cases">See a normal week for each role<ArrowRight size={16} aria-hidden /></Link></p>
      </section>

      <section id="safety" className="safe-section">
        <Head eyebrow="Trust" title="Careful with what matters" text="Company records are private, and money needs more than one person watching it." />
        <div className="safe-grid">
          {SAFE.map((item, i) => (
            <Reveal key={item.title} delay={(i % 3) * 0.1} className="pain-card">
              <span className="pain-icon"><item.icon size={18} aria-hidden /></span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </Reveal>
          ))}
        </div>
      </section>

      <section id="ready" className="ready-section">
        <Head eyebrow="Where we are" title="What works today, and what is next" text="We would rather tell you now than surprise you after you sign up." />
        <div className="ready-grid">
          {[
            { title: 'Ready today', items: READY, icon: Check, className: 'is-ready' },
            { title: 'Coming next', items: NEXT, icon: Hourglass, className: 'is-next' },
          ].map((side, s) => (
            <Reveal key={side.title} from={s ? 'right' : 'left'} className={`ready-card ${side.className}`}>
              <h3>{side.title}</h3>
              <ul>{side.items.map((item) => <li key={item}><side.icon size={14} aria-hidden />{item}</li>)}</ul>
            </Reveal>
          ))}
        </div>
        <p className="lp-more"><Link to="/changelog">See what changed and when<ArrowRight size={16} aria-hidden /></Link></p>
      </section>

      <section id="questions" className="faq-section">
        <Head eyebrow="Questions" title="Good things to ask first" text="Something else on your mind? Write to us." />
        <Reveal className="pg-folds">
          {FAQ.map(([question, answer], i) => <Fold key={question} title={question} open={open === i} onToggle={() => setOpen(open === i ? null : i)}><p>{answer}</p></Fold>)}
        </Reveal>
      </section>

      <CtaPanel tag="You, this Monday" title="Start the week knowing where everything is" text="Create your workspace, add this week’s tasks and invite one person. That is enough to see whether Onboad fits." />
    </>
  );
};

export default Landing;
