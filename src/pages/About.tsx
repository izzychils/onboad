import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, CheckSquare, Contact, Eye, Heart, MapPin, MessageSquare, ShieldCheck, Users, Wallet } from 'lucide-react';
import { CtaPanel, PageHero, usePublicPage } from '../components/public/Public';
import { EASE, Reveal } from '../components/public/motion';

const VALUES = [
  { icon: MessageSquare, title: 'Plain words', text: 'If a page needs a manual, we have not finished it. Buttons say what they do, and so do the figures.' },
  { icon: Eye, title: 'Show where it came from', text: 'Every total opens to the records behind it. Nobody has to trust a number they cannot check.' },
  { icon: ShieldCheck, title: 'Careful with money', text: 'Large payments need two people, posted records are never deleted, and Onboad never moves money itself.' },
  { icon: Heart, title: 'Honest about what is missing', text: 'Unfinished pages say “Coming soon”, and our news page lists them, so you always know what works.' },
];

const BUILT_FOR = [
  { icon: CheckSquare, title: 'Work', text: 'Tasks, projects, a calendar and goals, each with a clear owner.' },
  { icon: Wallet, title: 'Money', text: 'Invoices, budgets, bank matching and statements from one set of books.' },
  { icon: Contact, title: 'Customers', text: 'Everyone you sell to, from the first call to the renewal.' },
  { icon: Users, title: 'People', text: 'A directory, teams, roles and a planned first month for new people.' },
];

const STORY = [
  { when: 'October 2026', title: 'It began with first weeks', text: 'The first version was a checklist for new people: what to do, by when, and who helps. Everyone could see the same list.' },
  { when: 'The next question', title: 'It is never only onboarding', text: 'Invoices, budgets and customers raise the same two questions: who has it, and what happened to it?' },
  { when: 'December 2026', title: 'One place for the company', text: 'Work, approvals, money, customers and people moved into one workspace with the same rules and the same records.' },
];

/** The five parts, slowly circling the name. */
const Orbit: React.FC = () => (
  <div className="pg-orbit">
    <span className="pg-orbit-ring" /><span className="pg-orbit-ring is-inner" />
    <motion.div className="pg-orbit-turn" animate={{ rotate: 360 }} transition={{ duration: 44, repeat: Infinity, ease: 'linear' }}>
      {BUILT_FOR.map((part, i) => (
        <span key={part.title} className="pg-orbit-stop" style={{ transform: `rotate(${i * 90}deg) translateY(calc(var(--orbit) * -1)) rotate(${i * -90}deg)` }}>
          <motion.span style={{ x: '-50%', y: '-50%' }} animate={{ rotate: -360 }} transition={{ duration: 44, repeat: Infinity, ease: 'linear' }}><part.icon size={20} />{part.title}</motion.span>
        </span>
      ))}
    </motion.div>
    <img src="/logo.jpg" alt="" />
  </div>
);

const About: React.FC = () => {
  usePublicPage('About us | Onboad', 'Onboad is made in Rivers State, Nigeria, for growing companies that want their work, money, customers and people in one place.');
  return (
    <>
      <PageHero eyebrow="About us" title="We make the everyday side of a company calm" lead="Onboad is one workspace for work, money, customers and people. We build it in Nigeria for growing companies that have run out of spreadsheets." art={<Orbit />}>
        <span className="pg-place"><MapPin size={16} aria-hidden />Rivers State, Nigeria</span>
      </PageHero>

      <section className="pg-section">
        <Reveal className="pg-quote">
          <p>A company should not depend on who remembers what. When work, decisions and money are written down in one place, people argue less and finish more.</p>
          <span>Why we make Onboad</span>
        </Reveal>
      </section>

      <section className="pg-section">
        <Reveal className="section-header"><p className="section-eyebrow">Our story</p><h2>From a first week to the whole company</h2></Reveal>
        <div className="pg-story">
          <motion.span className="pg-story-line" aria-hidden initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 1.3, ease: EASE }} />
          {STORY.map((part, i) => (
            <Reveal key={part.title} delay={i * 0.16} className="pg-story-step">
              <span className="pg-story-dot" aria-hidden />
              <small>{part.when}</small>
              <h3>{part.title}</h3>
              <p>{part.text}</p>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="pg-section">
        <Reveal className="section-header"><p className="section-eyebrow">What we build</p><h2>Four things every company has</h2><p className="section-sub">They are usually kept in four different tools. We keep them together.</p></Reveal>
        <div className="pg-grid is-four">
          {BUILT_FOR.map((part, i) => (
            <Reveal key={part.title} delay={i * 0.08} className="pain-card"><span className="pain-icon"><part.icon size={18} aria-hidden /></span><h3>{part.title}</h3><p>{part.text}</p></Reveal>
          ))}
        </div>
        <p className="lp-more"><Link to="/#showcase">See it move on the home page<ArrowRight size={16} aria-hidden /></Link></p>
      </section>

      <section className="pg-section">
        <Reveal className="section-header"><p className="section-eyebrow">What we care about</p><h2>How we decide what to build</h2></Reveal>
        <div className="pg-grid is-two">
          {VALUES.map((value, i) => (
            <Reveal key={value.title} from={i % 2 ? 'right' : 'left'} delay={(i % 2) * 0.08} className="pg-value">
              <span className="step-icon"><value.icon size={22} aria-hidden /></span>
              <div><h3>{value.title}</h3><p>{value.text}</p></div>
            </Reveal>
          ))}
        </div>
      </section>

      <CtaPanel title="Come and see it for yourself" text="Create a workspace, or write to us with the part of your week that takes too long." />
    </>
  );
};

export default About;
