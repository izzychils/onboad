import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BarChart3, CheckSquare, ClipboardCheck, Kanban, ListChecks, Plus, Sparkle } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { approvalsFor, moveTask } from '../../../lib/actions';
import { invoiceState, profitAndLoss } from '../../../lib/finance';
import { addDays, dayShort, localDate, money, moneyShort, monthShort, percent, plural, quarterLabel, quarterMonths, quarterOf, relativeDay, shiftQuarter, today } from '../../../lib/format';
import { OUTCOME_LABEL, attainment, outcomeOf, scorecard } from '../../../lib/goals';
import { useOrgPath } from '../../../lib/hooks';
import { AvatarStack, Badge, Button, Empty, Group, LinkButton, Meter, Page, Panel, Pill, Row, RowList, Stat, Stats, Tick, rise, useParam } from '../../../components/ui/kit';
import { Bars, Columns } from '../../../components/ui/charts';
import { CohortPicker, OnboardingChecklist, planProgress } from '../../../components/work/OnboardingParts';
import { DueText, TaskBoard, TaskDrawer, TaskForm, useTaskMove } from '../../../components/work/TaskParts';
import { ApprovalRows } from './ApprovalRows';

type ViewId = 'day' | 'onboarding' | 'board' | 'numbers';

const greeting = () => {
  const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Lagos' }));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

const Today: React.FC = () => {
  const { view, me, can, ledger, bankOf, paid, filters, personName, act, inUnit } = useWorkspace();
  const { to } = useOrgPath();
  const [openTask, setOpenTask] = useParam('open');
  const [adding, setAdding] = useState(false);
  const { move, dialog } = useTaskMove();
  const now = today();
  const tasks = useMemo(() => view.tasks.filter((t) => inUnit(t.unitId)), [view.tasks, inUnit]);
  const approvals = approvalsFor(view, { me, can });

  /* ---------------------------------------------------------- my day */
  const mine = tasks.filter((t) => t.assigneeId === me.id && (t.status !== 'Done' || (t.completedAt && localDate(t.completedAt) === now)));
  const open = mine.filter((t) => t.status !== 'Done');
  const late = open.filter((t) => t.due < now);
  const weekEnd = addDays(now, 7);
  const dayGroups = [
    { label: 'Overdue', rows: mine.filter((t) => t.due < now) },
    { label: 'Today', rows: mine.filter((t) => t.due === now) },
    { label: 'This week', rows: mine.filter((t) => t.due > now && t.due <= weekEnd) },
    { label: 'Later', rows: mine.filter((t) => t.due > weekEnd) },
  ].filter((group) => group.rows.length > 0);

  /* ------------------------------------------------------- onboarding */
  const plans = view.onboarding;
  const own = plans.find((p) => p.memberId === me.id);
  const [hire, setHire] = useState(own?.memberId ?? plans[0]?.memberId ?? '');
  const plan = plans.find((p) => p.memberId === hire);

  /* ---------------------------------------------------------- numbers */
  const goals = view.goals.filter((g) => g.quarter === filters.quarter && inUnit(g.unitId));
  const card = scorecard(goals);
  const inScope = (unitId: string) => inUnit(unitId);
  const profitOf = (quarter: string) => profitAndLoss(ledger, view.accounts, (l) => quarterOf(l.date) === quarter && inScope(l.unitId));
  const seesMoney = can('finance.overview');
  const profit = seesMoney ? profitOf(filters.quarter) : null;
  const before = seesMoney ? profitOf(shiftQuarter(filters.quarter, -1)) : null;
  const overdue = view.invoices.filter((i) => inUnit(i.unitId)).map((i) => ({ i, s: invoiceState(i, paid) })).filter(({ s }) => s.status === 'Overdue');
  const overdueValue = overdue.reduce((sum, { i, s }) => sum + Math.round(s.outstanding * i.fxRate), 0);
  const cash = can('ledger.view') ? view.accounts.filter((a) => a.isBank).reduce((sum, a) => sum + Math.round(bankOf(a.id) * (a.openingRate ?? 1)), 0) : null;
  const cases = view.tickets.filter((t) => t.status !== 'Resolved' && t.status !== 'Closed' && inUnit(t.unitId));
  const months = [...quarterMonths(shiftQuarter(filters.quarter, -1)), ...quarterMonths(filters.quarter)].filter((m) => m <= now.slice(0, 7));

  const team = Array.from(new Set(tasks.map((t) => t.assigneeId))).map(personName);

  const views: Array<{ id: ViewId; title: string; icon: React.ElementType; text: string; show: boolean }> = [
    { id: 'day', title: 'Your day', icon: CheckSquare, text: 'What is yours to do, oldest first. Tick a row and it is done for everyone.', show: true },
    { id: 'onboarding', title: own && plans.length === 1 ? 'Your onboarding' : 'Onboarding checklists', icon: ListChecks, text: 'Who does what before day one and after. Every row has an owner.', show: plans.length > 0 },
    { id: 'board', title: 'Task board', icon: Kanban, text: 'Drag a card to move it. Blocked cards say what they are waiting for.', show: tasks.length > 0 },
    { id: 'numbers', title: 'Reports and goals', icon: BarChart3, text: seesMoney ? 'Money in, money spent and the goals you promised this quarter.' : 'How far along each goal is this quarter.', show: true },
  ];
  const [at, setAt] = useParam('view', 'day');
  const active = views.find((v) => v.id === at && v.show) ?? views[0];

  const head: Record<ViewId, { title: string; note: string; names: string[] }> = {
    day: { title: `${me.name.split(' ')[0]}'s day, ${dayShort(now)}`, note: `${plural(open.length, 'task')}, ${late.length} late, ${plural(approvals.length, 'approval')}`, names: Array.from(new Set(open.flatMap((t) => [t.createdBy, t.reviewerId ?? t.createdBy]))).map(personName) },
    onboarding: { title: plan ? `${personName(plan.memberId)}, started ${dayShort(view.members.find((m) => m.id === plan.memberId)?.startDate ?? now)}` : '', note: `${plural(plans.length, 'person', 'people')}, ${plans.reduce((n, p) => n + p.tasks.length, 0)} steps, 4 owners`, names: plans.flatMap((p) => [personName(p.memberId), personName(p.buddyId)]).filter((n, i, all) => all.indexOf(n) === i) },
    board: { title: 'Open work', note: `${plural(team.length, 'person', 'people')}, ${plural(tasks.filter((t) => t.status !== 'Done').length, 'task')}, ${tasks.filter((t) => t.status === 'Blocked').length} blocked`, names: team },
    numbers: { title: `${quarterLabel(filters.quarter)} so far`, note: `${card.achieved} of ${card.committed} goals achieved`, names: Array.from(new Set(goals.map((g) => g.ownerId))).map(personName) },
  };

  const tiles = [
    cash !== null && <Stat key="cash" label="Cash in the bank" value={moneyShort(cash)} note="Every account, today" to={to('finance')} />,
    profit && before && <Stat key="rev" label="Revenue" value={moneyShort(profit.revenue)} delta={before.revenue ? profit.revenue / before.revenue - 1 : null} note={before.revenue ? `against ${quarterLabel(shiftQuarter(filters.quarter, -1))}` : `Earned in ${quarterLabel(filters.quarter)}`} to={to(can('reports.finance') ? 'finance/reports' : 'finance')} />,
    profit && <Stat key="op" label="Operating profit" value={moneyShort(profit.operatingProfit)} note={`${percent(profit.operatingMargin)} margin`} to={to('finance')} />,
    can('invoice.view') && <Stat key="late" label="Overdue from customers" value={moneyShort(overdueValue)} note={plural(overdue.length, 'invoice')} to={to('finance/invoices?status=Overdue')} />,
    can('support.view') && <Stat key="cases" label="Open support cases" value={String(cases.length)} note={`${cases.filter((c) => c.slaDue.slice(0, 10) <= now).length} due today or late`} to={to('support')} />,
    <Stat key="tasks" label="Your open tasks" value={String(open.length)} note={late.length ? `${late.length} late` : 'None late'} to={to('work/tasks')} />,
    <Stat key="goals" label="Goals achieved" value={percent(card.successRate)} note={`${card.achieved} of ${card.committed} this quarter`} to={to('work/goals')} />,
    plans.length > 0 && <Stat key="ob" label={own && plans.length === 1 ? 'Your onboarding' : 'Onboarding on track'} value={own && plans.length === 1 ? percent(planProgress(own).share) : `${plans.filter((p) => planProgress(p).late === 0).length} of ${plans.length}`} note={own && plans.length === 1 ? `${planProgress(own).done} of ${planProgress(own).total} steps` : 'people with nothing late'} to={to('work/onboarding')} />,
  ].filter(Boolean).slice(0, 4);

  const lead = [
    approvals.length ? `${plural(approvals.length, 'thing')} waiting for your approval` : '',
    late.length ? `${plural(late.length, 'task')} late` : '',
  ].filter(Boolean).join(' and ');

  return (
    <Page
      title={`${greeting()}, ${me.name.split(' ')[0]}`}
      lead={lead ? `You have ${lead}.` : 'Nothing is late and nobody is waiting on you.'}
      aside={
        <>
          {approvals.length > 4 && <LinkButton to={to('home/approvals')} icon={ClipboardCheck}>All approvals</LinkButton>}
          <Button icon={Plus} onClick={() => setAdding(true)}>Add a task</Button>
        </>
      }
    >
      <Stats>{tiles}</Stats>

      <motion.div className="ob-window" variants={rise}>
        <section className="ob-window-main" aria-label={active.title}>
          <header className="ob-window-head">
            <div>
              <h2>{head[active.id].title}</h2>
              <p>{head[active.id].note}</p>
            </div>
            <AvatarStack key={active.id} names={head[active.id].names} />
          </header>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={active.id} className="ob-window-view" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}>
              {active.id === 'day' && (
                dayGroups.length === 0 && approvals.length === 0 ? (
                  <Empty icon={Sparkle} title="Your list is clear" action={<Button icon={Plus} onClick={() => setAdding(true)}>Add a task</Button>}>Tasks assigned to you will appear here, with the oldest first.</Empty>
                ) : (
                  <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }}>
                    {approvals.length > 0 && (
                      <Group label="Needs your approval" count={approvals.length}>
                        <ApprovalRows approvals={approvals.slice(0, 4)} />
                      </Group>
                    )}
                    {dayGroups.map((group) => (
                      <Group key={group.label} label={group.label} count={group.rows.filter((t) => t.status !== 'Done').length || undefined}>
                        <RowList label={group.label}>
                          {group.rows.sort((a, b) => a.due.localeCompare(b.due)).map((task) => (
                            <Row
                              key={task.id}
                              done={task.status === 'Done'}
                              lead={<Tick checked={task.status === 'Done'} label={`Finish ${task.title}`} onChange={() => (task.status === 'Done' ? move(task.id, 'Doing') : act('Finished a task', task.title, moveTask(task.id, 'Done')))} />}
                              title={task.title}
                              detail={view.projects.find((p) => p.id === task.projectId)?.name}
                              onOpen={() => setOpenTask(task.id)}
                              end={
                                <>
                                  <DueText task={task} />
                                  <Pill>{task.status === 'Doing' || task.status === 'Ready' ? task.priority : task.status}</Pill>
                                </>
                              }
                            />
                          ))}
                        </RowList>
                      </Group>
                    ))}
                  </motion.div>
                )
              )}

              {active.id === 'onboarding' && plan && (
                <>
                  {plans.length > 1 && <CohortPicker plans={plans} value={hire} onChange={setHire} />}
                  <OnboardingChecklist plan={plan} phases={['Before day 1', 'Week 1']} />
                </>
              )}

              {active.id === 'board' && <TaskBoard tasks={tasks} columns={['Ready', 'Doing', 'Review']} limit={5} onOpen={setOpenTask} onMove={move} />}

              {active.id === 'numbers' && (
                <div className="ob-numbers">
                  {seesMoney ? (
                    <Columns
                      title="Revenue and costs by month"
                      labels={months.map(monthShort)}
                      format={money}
                      axis={moneyShort}
                      height={250}
                      series={(['Revenue', 'Costs'] as const).map((label) => ({
                        id: label,
                        label,
                        color: label === 'Revenue' ? 'var(--series-ink)' : 'var(--series-amber)',
                        values: months.map((m) => {
                          const p = profitAndLoss(ledger, view.accounts, (l) => l.date.startsWith(m) && inScope(l.unitId));
                          return label === 'Revenue' ? p.revenue : p.directCosts + p.expenses;
                        }),
                      }))}
                    />
                  ) : (
                    <Bars format={(v) => `${Math.round(v)}%`} max={100} rows={goals.slice(0, 6).map((g) => ({ id: g.id, label: g.title, value: attainment(g) * 100 }))} />
                  )}
                  <div className="ob-kpis">
                    <Link to={to('work/goals')}><strong>{percent(card.successRate)}</strong><span>Goals fully achieved</span></Link>
                    <Link to={to('work/goals')}><strong>{percent(card.weighted)}</strong><span>Weighted progress</span></Link>
                    <Link to={to('work/tasks?status=Blocked')}><strong>{tasks.filter((t) => t.status === 'Blocked').length}</strong><span>Blockers open now</span></Link>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </section>

        <aside className="ob-cases" aria-label="Views">
          {views.filter((v) => v.show).map((v) => {
            const on = v.id === active.id;
            return (
              <motion.button key={v.id} type="button" layout="position" aria-pressed={on} className={`ob-case ${on ? 'is-active' : ''}`} onClick={() => setAt(v.id)}>
                <span className="ob-case-head">
                  <v.icon size={18} aria-hidden />
                  {v.title}
                </span>
                <AnimatePresence initial={false}>
                  {on && (
                    <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
                      <span>{v.text}</span>
                    </motion.p>
                  )}
                </AnimatePresence>
              </motion.button>
            );
          })}
          <Link className="ob-case-link" to={to({ day: 'work/tasks', onboarding: 'work/onboarding', board: 'work/tasks', numbers: 'work/goals' }[active.id])}>
            Open the full page <ArrowRight size={16} aria-hidden />
          </Link>
        </aside>
      </motion.div>

      <div className="ob-split">
        <div className="ob-column">
          <Panel title="Goals to watch" note="Closest to the deadline with the most left to do" action={<LinkButton size="sm" tone="quiet" to={to('work/goals')}>All goals</LinkButton>}>
            {goals.length === 0 ? (
              <p className="ob-muted">No goals set for {quarterLabel(filters.quarter)}.</p>
            ) : (
              <RowList>
                {[...goals].filter((g) => outcomeOf(g) !== 'achieved').sort((a, b) => a.deadline.localeCompare(b.deadline) || attainment(a) - attainment(b)).slice(0, 4).map((goal) => (
                  <Row key={goal.id} title={goal.title} detail={`${personName(goal.ownerId)}, ${relativeDay(goal.deadline).toLowerCase()}`} to={to(`work/goals?open=${goal.id}`)} end={<><Meter value={attainment(goal)} label={goal.title} /><Badge tone={outcomeOf(goal) === 'on_track' ? 'info' : undefined}>{OUTCOME_LABEL[outcomeOf(goal)]}</Badge></>} />
                ))}
              </RowList>
            )}
          </Panel>
        </div>
        <div className="ob-column">
          {view.announcements.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 2).map((item) => (
            <motion.article key={item.id} className="ob-note" variants={rise}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
              <small>{personName(item.by)}, {dayShort(item.at)}</small>
            </motion.article>
          ))}
        </div>
      </div>

      <TaskDrawer id={openTask} onClose={() => setOpenTask('')} onOpen={setOpenTask} />
      <TaskForm open={adding} onClose={() => setAdding(false)} />
      {dialog}
    </Page>
  );
};

export default Today;
