import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, Download } from 'lucide-react';
import { CtaPanel, PageHero, usePublicPage } from '../../components/public/Public';
import { EASE, Reveal } from '../../components/public/motion';
import { download } from '../../lib/format';
import { TEMPLATES, csvOf, textOf, type Template } from './plans';

const GROUPS = ['All', 'People', 'Work', 'Finance', 'Customers'] as const;

const Stack: React.FC = () => (
  <div className="pg-stack">
    {['Month end', 'Weekly meeting', 'First month'].map((title, i) => (
      <motion.div key={title} className="pg-stack-card" animate={{ y: [0, -7, 0] }} transition={{ duration: 6 + i, repeat: Infinity, ease: 'easeInOut', delay: i * 0.6 }} style={{ rotate: (i - 1) * 4, top: i * 46, left: i * 34 }}>
        <strong>{title}</strong>
        {[82, 64, 73].map((w, k) => <span key={w}><i className={k < i + 1 ? 'is-on' : ''} /><b style={{ width: `${w}%` }} /></span>)}
      </motion.div>
    ))}
  </div>
);

const Preview: React.FC<{ template: Template }> = ({ template }) => {
  const [note, setNote] = useState('');
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const say = (words: string) => {
    setNote(words);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNote(''), 2600);
  };
  const copy = () => {
    const done = navigator.clipboard?.writeText(textOf(template)) ?? Promise.reject(new Error('No clipboard'));
    done.then(() => say('Copied. Paste it into a spreadsheet or a document.'), () => say('Your browser did not allow copying. Download the file instead.'));
  };
  return (
    <>
      <p className="section-eyebrow">{template.group}</p>
      <h2>{template.title}</h2>
      <p>{template.text}</p>
      <div className="pg-actions">
        <button type="button" className="btn-ink" onClick={copy}>{note.startsWith('Copied') ? <Check size={17} aria-hidden /> : <Copy size={17} aria-hidden />}{note.startsWith('Copied') ? 'Copied' : 'Copy'}</button>
        <button type="button" className="btn-glass" onClick={() => { download(`onboad-${template.id}.csv`, csvOf(template)); say('Downloaded. It opens in Excel or Google Sheets.'); }}><Download size={17} aria-hidden />Download CSV</button>
        <span role="status">{note}</span>
      </div>
      <div className="pg-table" tabIndex={0} role="region" aria-label={template.title}>
        <table>
          <thead><tr>{template.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>
            {template.rows.map((row, i) => (
              <motion.tr key={row.join('|')} initial={{ x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 + i * 0.03, duration: 0.3, ease: EASE }}>
                {row.map((value, k) => <td key={k}>{value}</td>)}
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pg-tip"><strong>In Onboad: </strong>{template.use}</p>
    </>
  );
};

const Templates: React.FC = () => {
  usePublicPage('Template library | Onboad', 'Free plans to copy: a new person’s first month, weekly meetings, quarter goals, month end, bank statement layout and more.');
  const { hash } = useLocation();
  const go = useNavigate();
  const [group, setGroup] = useState<(typeof GROUPS)[number]>('All');
  const panel = useRef<HTMLDivElement>(null);
  const list = TEMPLATES.filter((t) => group === 'All' || t.group === group);
  const chosen = list.find((t) => `#${t.id}` === hash) ?? list[0];

  const choose = (id: string) => {
    go({ hash: id }, { replace: true, preventScrollReset: true });
    // On a phone the plan is under the list, so bring it into view.
    if (panel.current && panel.current.getBoundingClientRect().top > window.innerHeight * 0.7) panel.current.scrollIntoView({ block: 'start' });
  };

  return (
    <>
      <PageHero eyebrow="Template library" title={<>Good plans,<br />ready to copy</>} lead="Nine plans for the things every company does again and again. They are free, and you do not need an account." art={<Stack />} />

      <section className="pg-section">
        <div className="pg-chips" role="group" aria-label="Kinds of template">
          {GROUPS.map((g) => (
            <button key={g} type="button" className={`pg-chip ${group === g ? 'is-on' : ''}`} aria-pressed={group === g} onClick={() => setGroup(g)}>
              {group === g && <motion.span layoutId="template-group" className="pg-chip-fill" transition={{ duration: 0.35, ease: EASE }} />}
              <span>{g}</span>
              <em>{g === 'All' ? TEMPLATES.length : TEMPLATES.filter((t) => t.group === g).length}</em>
            </button>
          ))}
        </div>
        <div className="pg-pick">
          <ul className="pg-pick-list">
            {list.map((t, i) => (
              <motion.li key={t.id} layout initial={{ y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.35, ease: EASE }}>
                <button type="button" className={t === chosen ? 'is-on' : ''} aria-pressed={t === chosen} onClick={() => choose(t.id)}>
                  <strong>{t.title}</strong>
                  <span>{t.group}, {t.rows.length} rows</span>
                </button>
              </motion.li>
            ))}
          </ul>
          <Reveal className="pg-pick-panel">
            <div ref={panel}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={chosen.id} initial={{ y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>
                  <Preview template={chosen} />
                </motion.div>
              </AnimatePresence>
            </div>
          </Reveal>
        </div>
      </section>

      <CtaPanel title="Or let Onboad keep the list for you" text="Give each row an owner and a date, and everyone sees it on their own page the day it is due." second={{ label: 'Read the help centre', to: '/help' }} />
    </>
  );
};

export default Templates;
