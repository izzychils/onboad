import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { query } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { CalendarItem } from '../../../types/api';
import { addDays, day, monthName, today } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { Waiting } from '../../../components/ui/forms';
import { Button, Page, Panel, Row, RowList, UnitTag, useParam } from '../../../components/ui/kit';

type Kind = CalendarItem['kind'];

/** What each kind of day means, in words. */
const SAYS: Record<Kind, (title: string) => string> = {
  Task: (t) => t,
  Goal: (t) => t,
  Project: (t) => `${t} ends`,
  Invoice: (t) => `${t} is due`,
  'Follow-up': (t) => `Follow up: ${t}`,
  Expense: (t) => `${t} payment`,
  'Cancel by': (t) => `Last day to cancel ${t}`,
};
const PLURAL: Record<Kind, string> = { Task: 'Tasks', Goal: 'Goals', Project: 'Projects', Invoice: 'Invoices', 'Follow-up': 'Follow-ups', Expense: 'Regular payments', 'Cancel by': 'Cancel by' };

const shiftMonth = (month: string, by: number) => {
  const at = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
};

const Calendar: React.FC = () => {
  const { at, unitFilter } = useWorkspace();
  const { to } = useOrgPath();
  const now = today();
  const [month, setMonth] = useParam('month', now.slice(0, 7));
  const [picked, setPicked] = useState(now);
  const [kinds, setKinds] = useState<Set<Kind>>(new Set());
  const [direction, setDirection] = useState(1);

  const first = `${month}-01`;
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -lead);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const weeks = cells[35].startsWith(month) ? 6 : 5;

  // One call has every deadline this person may see, for the days on screen.
  const found = useApi<CalendarItem[]>(at(`/calendar${query({ from: cells[0], to: cells[weeks * 7 - 1], unit: unitFilter })}`), { keep: true });
  const entries = (found.data ?? []).filter((e) => e.status !== 'Done');
  const present = Array.from(new Set(entries.map((e) => e.kind)));
  const byDay = new Map<string, CalendarItem[]>();
  entries.filter((e) => kinds.size === 0 || kinds.has(e.kind)).forEach((e) => byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]));

  const turn = (by: number) => { setDirection(by); setMonth(shiftMonth(month, by)); };
  const list = byDay.get(picked) ?? [];

  return (
    <Page
      title="Calendar"
      lead="Every deadline you can open, in one place."
      aside={<><Button icon={ChevronLeft} aria-label="Previous month" onClick={() => turn(-1)} /><Button onClick={() => { setDirection(month < now ? 1 : -1); setMonth(now.slice(0, 7)); setPicked(now); }}>Today</Button><Button icon={ChevronRight} aria-label="Next month" onClick={() => turn(1)} /></>}
    >
      <div className="ob-chips">
        {present.map((kind) => {
          const on = kinds.has(kind);
          return <button key={kind} type="button" className={`ob-chip ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => setKinds((prev) => { const next = new Set(prev); if (on) next.delete(kind); else next.add(kind); return next; })}>{PLURAL[kind]}</button>;
        })}
      </div>
      {found.error && <Waiting of={{ ...found, data: undefined }} />}
      <div className="ob-split">
        <Panel title={monthName(month)}>
          <div className="ob-cal-days" aria-hidden>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}</div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={month} className="ob-cal" initial={{ opacity: 0, x: direction * 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: direction * -24 }} transition={{ duration: 0.2 }}>
              {cells.slice(0, weeks * 7).map((date) => {
                const items = byDay.get(date) ?? [];
                return (
                  <button key={date} type="button" aria-pressed={picked === date} aria-label={`${day(date)}, ${items.length} items`} className={`ob-cal-cell ${date.startsWith(month) ? '' : 'is-out'} ${date === now ? 'is-today' : ''} ${picked === date ? 'is-picked' : ''}`} onClick={() => setPicked(date)}>
                    <b>{Number(date.slice(8))}</b>
                    {items.slice(0, 2).map((e) => <span key={e.kind + e.id} className={date < now && e.kind === 'Task' ? 'is-late' : ''}>{SAYS[e.kind](e.title)}</span>)}
                    {items.length > 2 && <em>{items.length - 2} more</em>}
                    {items.length > 0 && <i aria-hidden />}
                  </button>
                );
              })}
            </motion.div>
          </AnimatePresence>
        </Panel>
        <Panel title={day(picked)} note={list.length || !found.data ? undefined : 'Nothing due'}>
          <RowList label={day(picked)}>
            {list.map((e) => <Row key={e.kind + e.id} title={SAYS[e.kind](e.title)} detail={e.kind} to={to(e.link)} end={e.unitId && <UnitTag id={e.unitId} />} />)}
          </RowList>
          {picked === now && list.length === 0 && <p className="ob-muted">A clear day. <Link className="ob-link" to={to('work/tasks')}>See all tasks</Link></p>}
        </Panel>
      </div>
    </Page>
  );
};

export default Calendar;
