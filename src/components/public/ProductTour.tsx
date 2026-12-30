import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'framer-motion';
import {
  ArrowRight, Check, CheckCircle2, CheckSquare, Circle, ClipboardCheck, Clock, Contact, Home, LayoutGrid, ListChecks, Pause, Play, Sun, Wallet,
} from 'lucide-react';
import { EASE } from './motion';

/* A small working picture of the product. It has the same menu, words and
   layout as the real pages, filled with a made-up company. */

const SECONDS = 7;

/** True a moment after a view opens, so one thing on it can visibly change. */
const useAfter = (ms: number): boolean => {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDone(true), ms);
    return () => window.clearTimeout(timer);
  }, [ms]);
  return done;
};

const Kpis: React.FC<{ items: Array<[label: string, value: string, note: string]> }> = ({ items }) => (
  <div className="tour-kpis">
    {items.map(([label, value, note], i) => (
      <motion.div key={label} className="report-kpi" initial={{ y: 14 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.07, duration: 0.4, ease: EASE }}>
        <span>{label}</span>
        <strong>{value}</strong>
        <span>{note}</span>
      </motion.div>
    ))}
  </div>
);

const Line: React.FC<{ title: string; end: React.ReactNode; note?: string; done?: boolean; at?: number }> = ({ title, note, end, done, at = 0 }) => (
  <motion.div className={`checklist-row ${done ? 'is-done' : ''}`} initial={{ x: -14 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.1 + at * 0.07, duration: 0.4, ease: EASE }}>
    <span className="checklist-check">
      {done ? <motion.span key="done" initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 16 }}><CheckCircle2 size={17} /></motion.span> : <Circle size={17} />}
    </span>
    <span className="checklist-title">{title}{note && <small>{note}</small>}</span>
    <span className="checklist-owner">{end}</span>
  </motion.div>
);

const Today: React.FC = () => {
  const ticked = useAfter(1700);
  return (
    <>
      <Kpis items={[['Cash in the bank', '₦15.2M', 'Every account, today'], ['Overdue from customers', '₦2.7M', '4 invoices'], ['To approve', '2', 'Waiting for you']]} />
      <div className="checklist-group">
        <span className="tour-label">Today</span>
        <Line title="Call Harbour View about the renewal" end="Customer" done={ticked} />
        <Line title="Decide on the school demo projector" end="Expense" at={1} />
        <Line title="Check the October campaign report" end="Review" at={2} />
      </div>
    </>
  );
};

const CARDS = [
  { id: 'a', title: 'Book print for the roadshow', tag: 'Marketing', due: 'Mon', column: 0 },
  { id: 'b', title: 'Write up why two schools left', tag: 'SchoolCare', due: 'Wed', column: 0 },
  { id: 'c', title: 'Test the entry kit with two hosts', tag: 'Events', due: 'Today', column: 1 },
  { id: 'd', title: 'Renew the support cover rota', tag: 'Support', due: 'Fri', column: 1 },
  { id: 'e', title: 'Report card export at full size', tag: 'SchoolCare', due: 'Thu', column: 2 },
];

const Work: React.FC = () => {
  const moved = useAfter(1700);
  return (
    <div className="app-board">
      {['Ready', 'Doing', 'Review'].map((title, column) => {
        const cards = CARDS.filter((c) => (moved && c.id === 'c' ? 2 : c.column) === column);
        return (
          <div key={title} className="board-col">
            <div className="board-col-head"><span>{title}</span><em>{cards.length}</em></div>
            {cards.map((card) => (
              <motion.div key={card.id} layoutId={`tour-card-${card.id}`} className={`board-card ${moved && card.id === 'c' ? 'is-moved' : ''}`} transition={{ duration: 0.7, ease: EASE }}>
                <p>{card.title}</p>
                <div className="board-card-meta"><span className="board-tag">{card.tag}</span><span className="board-due"><Clock size={12} /> {card.due}</span></div>
              </motion.div>
            ))}
          </div>
        );
      })}
    </div>
  );
};

const Approvals: React.FC = () => {
  const approved = useAfter(1900);
  return (
    <div className="checklist-group">
      <span className="tour-label">Needs your approval</span>
      {[
        ['Projector for school demos', 'Lisa asked. Two demos a week, and schools rarely have one', '₦185,000', 'Expense'],
        ['Cloud hosting, one year', 'Above the limit, so Chidi cannot post it alone', '₦3,200,000', 'Payment'],
        ['Marketing budget, next quarter', 'Emily changed two lines and gave a reason', '₦4,500,000', 'Budget'],
      ].map(([title, note, amount, kind], i) => {
        const yes = i === 0 && approved;
        return (
          <motion.div key={title} className={`tour-approval ${yes ? 'is-yes' : ''}`} initial={{ x: -14 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: i * 0.08, duration: 0.4, ease: EASE }}>
            <span className="tour-approval-words"><strong>{title}</strong><small>{note}</small></span>
            <span className="tour-amount">{amount}</span>
            <span className="checklist-owner">{kind}</span>
            <motion.span className="tour-yes" animate={yes ? { scale: [1, 0.9, 1.08, 1] } : { scale: 1 }} transition={{ duration: 0.45 }}><Check size={13} />{yes ? 'Approved' : 'Approve'}</motion.span>
          </motion.div>
        );
      })}
      <p className="tour-foot">Your own requests never show up here. Someone else has to decide those.</p>
    </div>
  );
};

const MONTHS: Array<[string, number, number]> = [['Jul', 58, 60], ['Aug', 62, 61], ['Sept', 88, 65], ['Oct', 63, 62], ['Nov', 59, 62], ['Dec', 71, 48]];

const Finance: React.FC = () => (
  <>
    <Kpis items={[['Revenue', '₦9.67M', 'This quarter'], ['Costs', '₦8.42M', 'This quarter'], ['Operating profit', '₦1.25M', '13% margin']]} />
    <div className="tour-chart">
      <div className="tour-legend"><span><i className="is-ink" />Revenue</span><span><i className="is-amber" />Costs</span></div>
      <div className="tour-bars">
        {MONTHS.map(([month, revenue, costs], i) => (
          <div key={month}>
            <div>
              {[revenue, costs].map((h, k) => <motion.i key={k} className={k ? 'is-amber' : 'is-ink'} style={{ height: `${h}%` }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.15 + i * 0.07 + k * 0.04, duration: 0.6, ease: EASE }} />)}
            </div>
            <span>{month}</span>
          </div>
        ))}
      </div>
    </div>
    <p className="tour-foot"><CheckCircle2 size={14} /> 41 of 48 bank lines matched with your books</p>
  </>
);

const Customers: React.FC = () => {
  const moved = useAfter(1700);
  const cards = [
    { id: 'p', name: 'Crestline School', note: 'Call on Monday', column: 0 },
    { id: 'q', name: 'Adunni Kitchens', note: 'Asked for a price', column: 0 },
    { id: 'r', name: 'Bright Path Academy', note: 'Shown on Tuesday', column: moved ? 2 : 1 },
    { id: 's', name: 'Harbour View College', note: 'Renews in 32 days', column: 2 },
  ];
  return (
    <div className="app-board">
      {['Lead', 'Demo', 'Active'].map((title, column) => {
        const own = cards.filter((c) => c.column === column);
        return (
          <div key={title} className="board-col">
            <div className="board-col-head"><span>{title}</span><em>{own.length}</em></div>
            {own.map((card) => (
              <motion.div key={card.id} layoutId={`tour-customer-${card.id}`} className={`board-card ${moved && card.id === 'r' ? 'is-moved' : ''}`} transition={{ duration: 0.7, ease: EASE }}>
                <p>{card.name}</p>
                <div className="board-card-meta"><span className="board-due"><Clock size={12} /> {moved && card.id === 'r' ? 'First invoice due' : card.note}</span></div>
              </motion.div>
            ))}
          </div>
        );
      })}
    </div>
  );
};

const People: React.FC = () => {
  const ticked = useAfter(1700);
  return (
    <div className="app-checklist">
      <div className="checklist-group">
        <span className="tour-label">Before day 1</span>
        <Line title="Sign contract and tax forms" end="HR" done />
        <Line title="Order laptop and accessories" end="IT" done at={1} />
      </div>
      <div className="checklist-group">
        <span className="tour-label">Week 1</span>
        <Line title="Meet your onboarding buddy" end="Manager" done={ticked} at={2} />
        <Line title="Read the employee handbook" end="New hire" at={3} />
        <Line title="Ship a small first change" end="New hire" at={4} />
      </div>
    </div>
  );
};

type ViewId = 'today' | 'work' | 'approvals' | 'finance' | 'customers' | 'people';

const VIEWS: Array<{ id: ViewId; nav: string; icon: React.ElementType; title: string; text: string; head: string; note: string; view: React.FC }> = [
  { id: 'today', nav: 'Home', icon: Sun, title: 'Start with your day', text: 'Everyone opens Onboad to their own list: what is late, what is due today, and what needs a yes or a no.', head: 'Good morning, Amara', note: '2 things are waiting for your approval', view: Today },
  { id: 'work', nav: 'Work', icon: CheckSquare, title: 'Give work an owner', text: 'Every task has one person, a date and a clear finish. Drag a card and the whole team sees it move.', head: 'Tasks', note: '24 open tasks, 2 late', view: Work },
  { id: 'approvals', nav: 'Home', icon: ClipboardCheck, title: 'Decide together', text: 'Payments above your limit, expenses and budgets wait for a second person. Who said yes stays on record.', head: 'Approvals', note: 'Everything that needs your yes or no', view: Approvals },
  { id: 'finance', nav: 'Finance', icon: Wallet, title: 'Know where money goes', text: 'Invoices, budgets and bank lines feed one set of books, so every report shows the same figures.', head: 'Finance', note: 'Built from posted transactions and issued invoices', view: Finance },
  { id: 'customers', nav: 'More', icon: Contact, title: 'Keep every customer', text: 'Follow each one from first call to renewal, with their contacts, projects and invoices on the same page.', head: 'Customers', note: '2 to follow up today', view: Customers },
  { id: 'people', nav: 'Work', icon: ListChecks, title: 'Welcome new people', text: 'Invite someone and their first month is planned: who does what, before day one and after it.', head: "Sam's first month", note: '3 of 12 steps done', view: People },
];

const MENU: Array<[string, React.ElementType]> = [['Home', Home], ['Work', CheckSquare], ['Finance', Wallet], ['More', LayoutGrid]];

const ProductTour: React.FC = () => {
  const { hash, key } = useLocation();
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [over, setOver] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { amount: 0.35 });
  const still = useReducedMotion();
  const running = playing && seen && !over && !still;
  const now = VIEWS[at];

  // The menu at the top links to one part of the tour, such as "/#show-finance".
  useEffect(() => {
    const wanted = VIEWS.findIndex((v) => `#show-${v.id}` === hash);
    if (wanted < 0) return;
    setAt(wanted);
    setPlaying(false);
  }, [hash, key]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setAt((n) => (n + 1) % VIEWS.length), SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [running, at]);

  // On a phone the names sit in one row that scrolls. Only the row moves, never the page.
  useEffect(() => {
    const row = list.current;
    const item = row?.children[at] as HTMLElement | undefined;
    if (row && item && row.scrollWidth > row.clientWidth) row.scrollTo({ left: item.offsetLeft - 16, behavior: 'smooth' });
  }, [at]);

  return (
    <motion.div
      ref={box}
      className="showcase-window"
      initial={{ y: 44, scale: 0.97 }}
      whileInView={{ y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: 0.8, ease: EASE }}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(true)}
      onPointerLeave={() => setOver(false)}
    >
      <div className="showcase-app" aria-hidden>
        <div className="app-sidebar">
          <div className="app-sidebar-brand"><img src="/logo.jpg" alt="" className="app-sidebar-logo" /><span>Onboad</span></div>
          <div className="app-sidebar-nav">
            {MENU.map(([label, Icon]) => (
              <span key={label} className={`app-side-item ${now.nav === label ? 'is-on' : ''}`}>
                {now.nav === label && <motion.span layoutId="tour-menu" className="app-side-ring" transition={{ duration: 0.45, ease: EASE }} />}
                <Icon size={15} /> {label}
                {label === 'Home' && <em className="app-side-badge">2</em>}
              </span>
            ))}
          </div>
          <div className="app-sidebar-foot">
            <div className="app-progress-label"><span>Goals this quarter</span><strong>45%</strong></div>
            <div className="app-progress-track"><motion.span initial={{ width: '0%' }} whileInView={{ width: '45%' }} viewport={{ once: true }} transition={{ duration: 1.1, delay: 0.3, ease: EASE }} /></div>
          </div>
        </div>
        <div className="app-main">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={now.id} initial={{ y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.28, ease: EASE }}>
              <div className="app-topbar">
                <div><strong className="tour-title">{now.head}</strong><p>{now.note}</p></div>
                <div className="app-topbar-people"><span className="avatar av-a">AO</span><span className="avatar av-b">TA</span><span className="avatar av-c">EL</span><span className="avatar av-more">+9</span></div>
              </div>
              <now.view />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <div className="showcase-cases">
        <div className="case-list" ref={list}>
          {VIEWS.map((view, i) => {
            const active = i === at;
            return (
              <button key={view.id} type="button" className={`case-item ${active ? 'is-active' : ''}`} aria-pressed={active} onClick={() => { setAt(i); setPlaying(false); }}>
                <span className="case-head"><view.icon size={18} aria-hidden />{view.title}</span>
                <span className="case-text"><span><span>{view.text}</span></span></span>
                {active && running && <motion.span key={at} className="case-timer" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: SECONDS, ease: 'linear' }} />}
              </button>
            );
          })}
        </div>
        <p className="case-note">{now.text}</p>
        <div className="case-foot">
          {!still && <button type="button" className="case-play" aria-label={playing ? 'Pause the tour' : 'Play the tour'} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}{playing ? 'Pause' : 'Play'}</button>}
          <Link to="/use-cases" className="case-link">See a normal week<ArrowRight size={16} aria-hidden /></Link>
        </div>
      </div>
    </motion.div>
  );
};

export default ProductTour;
