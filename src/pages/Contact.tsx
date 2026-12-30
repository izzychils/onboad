import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BookOpen, Check, Clock, Copy, Globe, LayoutTemplate, Mail, MapPin, Phone, Send, Shield } from 'lucide-react';
import { PageHero, usePublicPage } from '../components/public/Public';
import { EASE, Reveal } from '../components/public/motion';
import { SUPPORT_EMAIL } from '../components/public/site';

/** Write the real number here to show it on the page, such as '+234 803 123 4567'. */
const PHONE: string = '';

const TOPICS = [
  { id: 'question', label: 'A question', subject: 'A question about Onboad', hint: 'What would you like to know?' },
  { id: 'demo', label: 'A demo', subject: 'A demo of Onboad', hint: 'What does your company do, how many people are you, and which days suit you?' },
  { id: 'problem', label: 'A problem', subject: 'A problem in Onboad', hint: 'Which page were you on, what did you press, and what did you expect?' },
  { id: 'privacy', label: 'My data', subject: 'Data Request', hint: 'Which information is it about, and what would you like us to do?' },
];

/** Whether it is a working hour in Lagos right now. */
const isOpenNow = (): boolean => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = Number(get('hour'));
  return !['Sat', 'Sun'].includes(get('weekday')) && hour >= 9 && hour < 17;
};

const Contact: React.FC = () => {
  usePublicPage('Contact | Onboad', 'Write to the Onboad team for help, a demo or a question about your data. We answer on working days.');
  const [topic, setTopic] = useState(TOPICS[0]);
  const [company, setCompany] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState(false);
  const [open] = useState(isOpenNow);

  const body = `${message.trim()}${company.trim() ? `\n\nCompany: ${company.trim()}` : ''}`;
  const letter = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(topic.subject)}&body=${encodeURIComponent(body)}`;

  const copy = () => {
    void navigator.clipboard?.writeText(SUPPORT_EMAIL).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }, () => undefined);
  };

  return (
    <>
      <PageHero eyebrow="Contact" title="Tell us what you need" lead="Ask a question, book a demo or tell us what went wrong. We aim to answer within 24 business hours.">
        <span className={`pg-place ${open ? 'is-open' : ''}`}><i aria-hidden />{open ? 'Support hours are on right now' : 'Outside support hours. We answer on the next working day'}</span>
      </PageHero>

      <section className="pg-section">
        <div className="pg-contact">
          <Reveal from="left" className="pg-letter">
            <h2>Write to us</h2>
            <p>Choose what it is about, and your email app opens with the message ready to send.</p>
            <div className="pg-chips" role="group" aria-label="What is it about?">
              {TOPICS.map((t) => (
                <button key={t.id} type="button" className={`pg-chip ${t === topic ? 'is-on' : ''}`} aria-pressed={t === topic} onClick={() => setTopic(t)}>
                  {t === topic && <motion.span layoutId="contact-topic" className="pg-chip-fill" transition={{ duration: 0.35, ease: EASE }} />}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
            <label className="pg-field"><span>Your message</span>
              <textarea rows={6} maxLength={1500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={topic.hint} />
            </label>
            <label className="pg-field"><span>Your company <small>optional</small></span>
              <input value={company} maxLength={120} onChange={(e) => setCompany(e.target.value)} autoComplete="organization" />
            </label>
            <div className="pg-actions">
              <a className="btn-ink" href={letter} onClick={() => setSent(true)}><Send size={17} aria-hidden />Open in my email app</a>
              <AnimatePresence>{sent && <motion.span role="status" initial={{ x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>Nothing opened? Write to {SUPPORT_EMAIL} from any email.</motion.span>}</AnimatePresence>
            </div>
            <p className="pg-safe"><Shield size={17} aria-hidden />Never send a password, a sign-in code or a recovery code. We will never ask for one.</p>
          </Reveal>

          <div className="pg-reach">
            <Reveal from="right" className="pg-reach-card is-main">
              <Mail size={20} aria-hidden />
              <div><h3>Email</h3><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></div>
              <button type="button" onClick={copy} aria-label="Copy the email address">{copied ? <Check size={17} /> : <Copy size={17} />}</button>
            </Reveal>
            {PHONE && <Reveal from="right" delay={0.05} className="pg-reach-card"><Phone size={20} aria-hidden /><div><h3>Phone and WhatsApp</h3><a href={`tel:${PHONE.replace(/\s/g, '')}`}>{PHONE}</a></div></Reveal>}
            <Reveal from="right" delay={0.08} className="pg-reach-card"><Clock size={20} aria-hidden /><div><h3>Support hours</h3><p>Monday to Friday, 9:00 to 17:00 (WAT)</p><p>Messages sent outside these hours wait for the next working day</p></div></Reveal>
            <Reveal from="right" delay={0.16} className="pg-reach-card"><MapPin size={20} aria-hidden /><div><h3>Address</h3><p>Rivers State, Nigeria</p></div></Reveal>
            <Reveal from="right" delay={0.24} className="pg-reach-card"><Globe size={20} aria-hidden /><div><h3>Website</h3><a href="https://www.onboad.com/">www.onboad.com</a></div></Reveal>
          </div>
        </div>
      </section>

      <section className="pg-section">
        <Reveal className="section-header"><p className="section-eyebrow">Maybe quicker</p><h2>The answer may already be here</h2></Reveal>
        <div className="pg-grid is-two">
          {[
            { to: '/help', icon: BookOpen, title: 'Help centre', text: 'Step by step answers for invoices, invitations, bank files, passwords and more.' },
            { to: '/templates', icon: LayoutTemplate, title: 'Template library', text: 'Ready plans for a first month, a weekly meeting, month end and more.' },
          ].map((card, i) => (
            <Reveal key={card.to} from={i ? 'right' : 'left'}>
              <Link to={card.to} className="pg-link-card"><span className="step-icon"><card.icon size={22} aria-hidden /></span><span><strong>{card.title}</strong><small>{card.text}</small></span><ArrowRight size={18} aria-hidden /></Link>
            </Reveal>
          ))}
        </div>
      </section>
    </>
  );
};

export default Contact;
