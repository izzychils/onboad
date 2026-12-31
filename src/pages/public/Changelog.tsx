import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useSpring } from 'framer-motion';
import { Hourglass } from 'lucide-react';
import { CtaPanel, PageHero, usePublicPage } from '../../components/public/Public';
import { Reveal } from '../../components/public/motion';

/* Dates come from the project's own history. Add new releases at the top. */
const RELEASES: Array<{ date: string; iso: string; title: string; text: string; items: string[] }> = [
  {
    date: '31 December 2026', iso: '2026-12-31', title: 'Onboad as an app', text: 'You can now put your workspace on your phone or computer, beside your other apps.',
    items: ['Press Get the app at the bottom of the menu, or under More on a phone', 'It opens in its own window and starts faster', 'It tells you when you are offline, and comes back by itself', 'Your company’s records are never kept on the device'],
  },
  {
    date: '30 December 2026', iso: '2026-12-30', title: 'A clearer website', text: 'The public pages now describe the product as it is today.',
    items: ['A moving tour of the workspace on the home page', 'A help centre with step by step answers', 'A template library with plans you can copy or download', 'Use cases for owners, finance, team leads and HR', 'A list of what is ready and what is still coming'],
  },
  {
    date: '29 December 2026', iso: '2026-12-29', title: 'Your real company', text: 'Everything you enter is now saved in your own company, and only your company’s records are shown.',
    items: ['Sign-up with email confirmation, and invitations by email', 'Two-step sign-in with recovery codes, and a list of where you are signed in', 'One sign-in for several companies', 'Pages that are not finished say “Coming soon” instead of showing examples'],
  },
  {
    date: '27 December 2026', iso: '2026-12-27', title: 'One workspace for the whole company', text: 'Onboad grew from an onboarding tool into a place for work, money, customers and people.',
    items: ['Tasks, projects, calendar, goals and a quarterly review', 'Approvals for payments, expenses, budgets and finished work', 'Invoices, receipts, budgets, bank matching and financial statements', 'Customers from the first call to the renewal', 'Nine roles, units for each brand and an audit trail'],
  },
  {
    date: '11 October 2026', iso: '2026-10-11', title: 'The name Onboad', text: 'The product got its name, its black and glass look, and its first public pages.',
    items: ['A new home page', 'About, contact and legal pages', 'Better menus on phones'],
  },
  {
    date: '10 October 2026', iso: '2026-10-10', title: 'The first version', text: 'It began with one idea: nobody should spend their first week wondering what to do.',
    items: ['A checklist for every new person', 'A team page with progress', 'A resource page and simple reports'],
  },
];

const NEXT: Array<[title: string, text: string]> = [
  ['Notifications', 'Approvals, tasks and mentions on your phone or computer, even when Onboad is closed'],
  ['Messages', 'Chats and channels beside the work they are about'],
  ['Support tickets', 'Problems customers report, with an owner and a due time'],
  ['Documents and contracts', 'Files kept with the right people, and end dates you will not miss'],
  ['Payroll and activity profit', 'Pay runs with approval, and profit for each event or campaign'],
  ['Your own tables', 'Lists you design yourself, with formulas'],
  ['Automatic reminders', 'Rules that tell people when something is late or about to end'],
];

const Changelog: React.FC = () => {
  usePublicPage("What's new | Onboad", 'Every release of Onboad with its date, and the parts that are coming next.');
  const line = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: line, offset: ['start 70%', 'end 60%'] });
  const scaleY = useSpring(scrollYProgress, { stiffness: 120, damping: 26 });

  return (
    <>
      <PageHero eyebrow="What’s new" title="What changed, and when" lead="Every release in plain words, with the newest first. What is not ready yet is at the end." />
      <section className="pg-section is-narrow">
        <div className="pg-time" ref={line}>
          <span className="pg-time-track" aria-hidden><motion.i style={{ scaleY }} /></span>
          {RELEASES.map((r, i) => (
            <Reveal key={r.iso} from="right" className="pg-release">
              <span className={`pg-time-dot ${i === 0 ? 'is-new' : ''}`} aria-hidden />
              <time dateTime={r.iso}>{r.date}</time>
              <h2>{r.title}{i === 0 && <em>Newest</em>}</h2>
              <p>{r.text}</p>
              <ul>{r.items.map((item) => <li key={item}>{item}</li>)}</ul>
            </Reveal>
          ))}
        </div>
      </section>

      <section id="next" className="pg-section">
        <Reveal className="section-header">
          <p className="section-eyebrow">Coming next</p>
          <h2>What we are working on</h2>
          <p className="section-sub">We do not promise dates. Inside the workspace these pages say “Coming soon” until they really work.</p>
        </Reveal>
        <div className="pg-grid">
          {NEXT.map(([title, text], i) => (
            <Reveal key={title} delay={(i % 3) * 0.08} className="pain-card">
              <span className="pain-icon"><Hourglass size={18} aria-hidden /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </Reveal>
          ))}
        </div>
        <p className="lp-more">Need one of these first? <Link to="/contact">Tell us which one</Link></p>
      </section>

      <CtaPanel title="Try the newest version" text="Your workspace is always up to date. There is nothing to install." second={{ label: 'Read the help centre', to: '/help' }} />
    </>
  );
};

export default Changelog;
