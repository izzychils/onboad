import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { addDays, day, localDate, monthName, today } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { invoiceState } from '../../../lib/finance';
import { Button, Page, Panel, Row, RowList, useParam } from '../../../components/ui/kit';

type Kind = 'Task' | 'Project' | 'Goal' | 'Invoice' | 'Follow-up' | 'Contract' | 'Expense';
interface Entry { id: string; date: string; title: string; kind: Kind; link: string }

const shiftMonth = (month: string, by: number) => {
  const at = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
};

const Calendar: React.FC = () => {
  const { view, inUnit, paid, me, can } = useWorkspace();
  const { to } = useOrgPath();
  const now = today();
  const [month, setMonth] = useParam('month', now.slice(0, 7));
  const [picked, setPicked] = useState(now);
  const [kinds, setKinds] = useState<Set<Kind>>(new Set());
  const [direction, setDirection] = useState(1);

  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [];
    view.tasks.filter((t) => t.status !== 'Done' && inUnit(t.unitId) && (can('work.all') || t.assigneeId === me.id)).forEach((t) => list.push({ id: t.id, date: t.due, title: t.title, kind: 'Task', link: `work/tasks?open=${t.id}` }));
    view.projects.filter((p) => inUnit(p.unitId) && p.status !== 'Done').forEach((p) => list.push({ id: p.id, date: p.end, title: `${p.name} ends`, kind: 'Project', link: `work/projects/${p.id}` }));
    view.goals.filter((g) => inUnit(g.unitId) && g.ownerId === me.id).forEach((g) => list.push({ id: g.id, date: g.deadline, title: g.title, kind: 'Goal', link: `work/goals?q=${g.quarter}&open=${g.id}` }));
    view.invoices.filter((i) => inUnit(i.unitId) && invoiceState(i, paid).outstanding > 0).forEach((i) => list.push({ id: i.id, date: i.dueDate, title: `${i.number} is due`, kind: 'Invoice', link: `finance/invoices/${i.id}` }));
    view.customers.filter((c) => inUnit(c.unitId) && c.nextFollowUp && c.stage !== 'Churned').forEach((c) => list.push({ id: c.id, date: c.nextFollowUp, title: `Follow up: ${c.name}`, kind: 'Follow-up', link: `customers/${c.id}` }));
    view.contracts.filter((c) => inUnit(c.unitId) && c.status === 'Active').forEach((c) => list.push({ id: c.id, date: c.expiryDate, title: `${c.counterparty} contract ends`, kind: 'Contract', link: `contracts?open=${c.id}` }));
    view.recurring.filter((r) => inUnit(r.unitId)).forEach((r) => list.push({ id: r.id, date: r.nextDue, title: `${r.vendor} payment`, kind: 'Expense', link: 'finance/expenses?tab=recurring' }));
    return list.map((e) => ({ ...e, date: localDate(e.date) }));
  }, [view, inUnit, paid, me.id, can]);

  const present = Array.from(new Set(entries.map((e) => e.kind)));
  const shown = entries.filter((e) => kinds.size === 0 || kinds.has(e.kind));
  const byDay = new Map<string, Entry[]>();
  shown.forEach((e) => byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]));

  const first = `${month}-01`;
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -lead);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const weeks = cells[35].startsWith(month) ? 6 : 5;
  const turn = (by: number) => { setDirection(by); setMonth(shiftMonth(month, by)); };
  const list = byDay.get(picked) ?? [];

  return (
    <Page
      title="Calendar"
      lead="Deadlines from every module you can open, in one place."
      aside={<><Button icon={ChevronLeft} aria-label="Previous month" onClick={() => turn(-1)} /><Button onClick={() => { setDirection(month < now ? 1 : -1); setMonth(now.slice(0, 7)); setPicked(now); }}>Today</Button><Button icon={ChevronRight} aria-label="Next month" onClick={() => turn(1)} /></>}
    >
      <div className="ob-chips">
        {present.map((kind) => {
          const on = kinds.has(kind);
          return <button key={kind} type="button" className={`ob-chip ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => setKinds((prev) => { const next = new Set(prev); if (on) next.delete(kind); else next.add(kind); return next; })}>{kind}s</button>;
        })}
      </div>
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
                    {items.slice(0, 2).map((e) => <span key={e.kind + e.id} className={date < now && e.kind === 'Task' ? 'is-late' : ''}>{e.title}</span>)}
                    {items.length > 2 && <em>{items.length - 2} more</em>}
                    {items.length > 0 && <i aria-hidden />}
                  </button>
                );
              })}
            </motion.div>
          </AnimatePresence>
        </Panel>
        <Panel title={day(picked)} note={list.length ? undefined : 'Nothing due'}>
          <RowList label={day(picked)}>
            {list.map((e) => <Row key={e.kind + e.id} title={e.title} detail={e.kind} to={to(e.link)} />)}
          </RowList>
          {picked === now && list.length === 0 && <p className="ob-muted">A clear day. <Link className="ob-link" to={to('work/tasks')}>See all tasks</Link></p>}
        </Panel>
      </div>
    </Page>
  );
};

export default Calendar;
