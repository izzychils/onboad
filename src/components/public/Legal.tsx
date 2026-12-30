import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Printer } from 'lucide-react';
import { PageHero, usePublicPage } from './Public';
import { EASE, Reveal } from './motion';

export interface Clause {
  id: string;
  title: string;
  body: React.ReactNode;
}

const PAGES = [
  { to: '/privacy', label: 'Privacy policy' },
  { to: '/terms', label: 'Terms of use' },
  { to: '/terms-and-conditions', label: 'Terms and conditions' },
];

/** The clause now being read, for the list at the side. */
const useReading = (clauses: Clause[]) => {
  const [now, setNow] = useState(clauses[0].id);
  useEffect(() => {
    const look = () => {
      const passed = clauses.filter((c) => (document.getElementById(c.id)?.getBoundingClientRect().top ?? Infinity) < 180);
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      setNow(atEnd ? clauses[clauses.length - 1].id : passed[passed.length - 1]?.id ?? clauses[0].id);
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    window.addEventListener('resize', look);
    return () => {
      window.removeEventListener('scroll', look);
      window.removeEventListener('resize', look);
    };
  }, [clauses]);
  return now;
};

export const LegalPage: React.FC<{
  title: string;
  description: string;
  lead: string;
  updated: string;
  /** What it says, in a few plain lines. The clauses are what counts. */
  short: string[];
  clauses: Clause[];
}> = ({ title, description, lead, updated, short, clauses }) => {
  usePublicPage(`${title} | Onboad`, description);
  const { pathname } = useLocation();
  const now = useReading(clauses);
  return (
    <>
      <PageHero eyebrow="Legal" title={title} lead={lead}>
        <div className="pg-legal-tabs">
          {PAGES.map((page) => <Link key={page.to} to={page.to} aria-current={page.to === pathname ? 'page' : undefined}>{page.label}</Link>)}
        </div>
      </PageHero>
      <section className="pg-section">
        <Reveal className="pg-short">
          <h2>In short</h2>
          <ul>{short.map((line) => <li key={line}><Check size={17} aria-hidden />{line}</li>)}</ul>
          <p>This summary is only here to help. The full text below is what counts.</p>
        </Reveal>
        <div className="pg-legal">
          <nav className="pg-toc" aria-label="On this page">
            <strong>On this page</strong>
            {clauses.map((c, i) => (
              <a key={c.id} href={`#${c.id}`} aria-current={c.id === now ? 'location' : undefined}>
                {c.id === now && <motion.span layoutId="legal-now" className="pg-toc-mark" transition={{ duration: 0.3, ease: EASE }} />}
                {i + 1}. {c.title}
              </a>
            ))}
            <button type="button" onClick={() => window.print()}><Printer size={15} aria-hidden />Print or save as PDF</button>
          </nav>
          <article className="pg-clauses">
            <p className="pg-updated">Last updated {updated}</p>
            {clauses.map((c, i) => (
              <section key={c.id} id={c.id}>
                <h2><span>{i + 1}</span>{c.title}</h2>
                {c.body}
              </section>
            ))}
            <div className="pg-ask"><p>Is something here not clear?</p><Link to="/contact" className="btn-ink">Ask us<ArrowRight size={17} aria-hidden /></Link></div>
          </article>
        </div>
      </section>
    </>
  );
};
