import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BarChart3, CheckSquare, ClipboardCheck, Kanban, ListChecks, Megaphone, Plus, Sparkle } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { call, query } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { Approvals, GoalsPage, Home, OnboardingPlan, Overview, Project, Task } from '../../../types/api';
import { dayShort, hourNow, money, moneyShort, monthShort, percent, plural, quarterLabel, relativeDay, today } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { FormDialog, Waiting, useForm } from '../../../components/ui/forms';
import { AvatarStack, Button, Empty, Field, Group, Input, LinkButton, Meter, Page, Panel, Pill, Row, RowList, Stat, Stats, TextArea, Tick, rise, useParam } from '../../../components/ui/kit';
import { Bars, Columns } from '../../../components/ui/charts';
import { CohortPicker, OnboardingChecklist, planProgress } from '../../../components/work/OnboardingParts';
import { DueText, TaskBoard, TaskDrawer, TaskForm, useTaskMove } from '../../../components/work/TaskParts';
import { OutcomeBadge } from '../work/Goals';
import { ApprovalRows } from './ApprovalRows';

type ViewId = 'day' | 'onboarding' | 'board' | 'numbers';

const greeting = () => {
  const hour = hourNow();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

const unique = (names: string[]) => names.filter((name, i, all) => all.indexOf(name) === i);

const Announce: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { at } = useWorkspace();
  const form = useForm();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const save = async () => {
    if (!title.trim() || !body.trim()) return form.refuse('Give it a title and a message.', title.trim() ? 'body' : 'title');
    if (!(await form.submit(() => call('POST', at('/announcements'), { title: title.trim(), body: body.trim() })))) return;
    setTitle('');
    setBody('');
    onClose();
  };
  return (
    <FormDialog open={open} onClose={onClose} title="Post an announcement" note="Everyone in the company sees the newest two on their home page." form={form} save="Post it" onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Title" wide error={form.errorOf('title')}><Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Message" wide error={form.errorOf('body')}><TextArea value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} /></Field>
      </div>
    </FormDialog>
  );
};

const Today: React.FC = () => {
  const { at, me, can, company, person, personName, filters, unitFilter, announcements } = useWorkspace();
  const { to } = useOrgPath();
  const [openTask, setOpenTask] = useParam('open');
  const [view, setView] = useParam('view', 'day');
  const [adding, setAdding] = useState(false);
  const [posting, setPosting] = useState(false);
  const [hire, setHire] = useState('');
  const { move, placed, dialog } = useTaskMove();
  const now = today();

  const home = useApi<Home>(at('/home'));
  const approvals = useApi<Approvals>(home.data?.waitingForYou ? at('/approvals') : null).data?.waiting ?? [];
  const board = useApi<Task[]>(at(`/tasks${query({ unit: unitFilter })}`), { keep: true });
  const plans = useApi<OnboardingPlan[]>(at('/onboarding')).data ?? [];
  const goalsPage = useApi<GoalsPage>(at(`/goals?quarter=${filters.quarter}`)).data;
  const overview = useApi<Overview>(can('finance.overview') ? at(`/reports/overview${query({ quarter: filters.quarter, unit: unitFilter })}`) : null, { keep: true }).data;
  const projects = useApi<Project[]>(at('/projects')).data ?? [];

  /* ---------------------------------------------------------- my day */
  const late = placed(home.data?.late ?? []);
  const dueToday = placed(home.data?.dueToday ?? []);
  const next = placed(home.data?.next ?? []);
  const open = [...late, ...dueToday, ...next].filter((t) => t.status !== 'Done');
  const dayGroups = [
    { label: 'Overdue', rows: late },
    { label: 'Today', rows: dueToday },
    { label: 'Coming up', rows: next },
  ].filter((group) => group.rows.length > 0);
  const waiting = home.data?.waitingForYou ?? 0;

  /* ------------------------------------------------------ everything else */
  const own = plans.find((p) => p.memberId === me.id);
  const plan = plans.find((p) => p.memberId === hire) ?? own ?? plans[0];
  const tasks = placed(board.data ?? []);
  const goals = (goalsPage?.goals ?? []).filter((g) => filters.unitId === 'all' || !g.unitId || g.unitId === filters.unitId);
  const score = goalsPage?.scores.all;
  const blocked = tasks.filter((t) => t.status === 'Blocked').length;
  const team = unique(tasks.flatMap((t) => (t.assigneeId ? [personName(t.assigneeId)] : [])));
  const onlyMine = own && plans.length === 1;

  const views: Array<{ id: ViewId; title: string; icon: React.ElementType; text: string; show: boolean }> = [
    { id: 'day', title: 'Your day', icon: CheckSquare, text: 'What is yours to do, oldest first. Tick a row and it is done for everyone.', show: true },
    { id: 'onboarding', title: onlyMine ? 'Your onboarding' : 'Onboarding checklists', icon: ListChecks, text: 'Who does what before day one and after. Every row has an owner.', show: plans.length > 0 },
    { id: 'board', title: 'Task board', icon: Kanban, text: 'Drag a card to move it. Blocked cards say what they are waiting for.', show: tasks.length > 0 },
    { id: 'numbers', title: 'Reports and goals', icon: BarChart3, text: overview ? 'Money in, money spent and the goals you promised this quarter.' : 'How far along each goal is this quarter.', show: Boolean(overview) || goals.length > 0 },
  ];
  const active = views.find((v) => v.id === view && v.show) ?? views[0];

  const head: Record<ViewId, { title: string; note: string; names: string[] }> = {
    day: { title: `${me.name.split(' ')[0]}'s day, ${dayShort(now)}`, note: `${plural(open.length, 'task')}, ${late.length} late, ${plural(waiting, 'approval')}`, names: unique(open.flatMap((t) => [t.createdBy, t.reviewerId].filter(Boolean).map(personName))) },
    onboarding: { title: plan ? `${personName(plan.memberId)}, ${person(plan.memberId)?.startDate ? `started ${dayShort(person(plan.memberId)?.startDate as string)}` : 'no start day yet'}` : '', note: `${plural(plans.length, 'person', 'people')}, ${plans.reduce((n, p) => n + p.tasks.length, 0)} steps`, names: unique(plans.flatMap((p) => [p.memberId, p.buddyId].filter(Boolean).map(personName))) },
    board: { title: 'Open work', note: `${plural(team.length, 'person', 'people')}, ${plural(tasks.filter((t) => t.status !== 'Done').length, 'task')}, ${blocked} blocked`, names: team },
    numbers: { title: `${quarterLabel(filters.quarter)} so far`, note: score ? `${score.achieved} of ${score.committed} goals achieved` : '', names: unique(goals.map((g) => personName(g.ownerId))) },
  };

  const before = overview?.before.revenue;
  const tiles = [
    overview && overview.cash !== null && <Stat key="cash" label="Cash in the bank" value={moneyShort(overview.cash)} note="Every account, today" to={to('finance')} />,
    overview && <Stat key="rev" label="Revenue" value={moneyShort(overview.totals.revenue)} delta={before ? overview.totals.revenue / before - 1 : null} note={before ? `against ${quarterLabel(overview.comparedWith)}` : `Earned in ${quarterLabel(overview.quarter)}`} to={to(can('reports.finance') ? 'finance/reports' : 'finance')} />,
    overview && <Stat key="op" label="Operating profit" value={moneyShort(overview.totals.operatingProfit)} note={`${percent(overview.totals.operatingMargin)} margin`} to={to('finance')} />,
    home.data && home.data.lateInvoices !== null && <Stat key="late" label="Late invoices" value={String(home.data.lateInvoices)} note={home.data.lateInvoices ? 'Customers to chase' : 'Everyone is on time'} to={to('finance/invoices?status=Overdue')} />,
    home.data && <Stat key="wait" label="Waiting for you" value={String(waiting)} note={waiting ? 'Your yes or no' : 'Nothing to decide'} to={to('home/approvals')} />,
    home.data && <Stat key="tasks" label="Your open tasks" value={String(open.length)} note={late.length ? `${late.length} late` : 'None late'} to={to('work/tasks?who=mine')} />,
    score && <Stat key="goals" label="Goals achieved" value={percent(score.successRate)} note={`${score.achieved} of ${score.committed} this quarter`} to={to('work/goals')} />,
    plan && <Stat key="ob" label={onlyMine ? 'Your onboarding' : 'Onboarding on track'} value={onlyMine && own ? percent(planProgress(own).share) : `${plans.filter((p) => planProgress(p).late === 0).length} of ${plans.length}`} note={onlyMine && own ? `${planProgress(own).done} of ${planProgress(own).total} steps` : 'people with nothing late'} to={to('work/onboarding')} />,
  ].filter(Boolean).slice(0, 4);

  const lead = [waiting ? `${plural(waiting, 'thing')} waiting for your approval` : '', late.length ? `${plural(late.length, 'task')} late` : ''].filter(Boolean).join(' and ');

  return (
    <Page
      title={`${greeting()}, ${me.name.split(' ')[0]}`}
      lead={!home.data ? undefined : lead ? `You have ${lead}.` : 'Nothing is late and nobody is waiting on you.'}
      aside={
        <>
          {waiting > 4 && <LinkButton to={to('home/approvals')} icon={ClipboardCheck}>All approvals</LinkButton>}
          <Button icon={Plus} onClick={() => setAdding(true)}>Add a task</Button>
        </>
      }
    >
      {tiles.length > 0 ? <Stats key="ready">{tiles}</Stats> : !home.error && <div className="ob-stats" aria-hidden>{[0, 1, 2, 3].map((i) => <span key={i} className="ob-skeleton is-tile" />)}</div>}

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
                <Waiting of={home}>
                  {dayGroups.length === 0 && waiting === 0 ? (
                    <Empty icon={Sparkle} title="Your list is clear" action={<Button icon={Plus} onClick={() => setAdding(true)}>Add a task</Button>}>Tasks assigned to you will appear here, with the oldest first.</Empty>
                  ) : (
                    <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }}>
                      {approvals.length > 0 && (
                        <Group label="Needs your approval" count={waiting}>
                          <ApprovalRows items={approvals.slice(0, 4)} />
                        </Group>
                      )}
                      {dayGroups.map((group) => (
                        <Group key={group.label} label={group.label} count={group.rows.filter((t) => t.status !== 'Done').length || undefined}>
                          <RowList label={group.label}>
                            {group.rows.map((task) => (
                              <Row
                                key={task.id}
                                done={task.status === 'Done'}
                                lead={<Tick checked={task.status === 'Done'} label={`Finish ${task.title}`} onChange={task.status === 'Done' ? undefined : () => move(task, 'Done')} />}
                                title={task.title}
                                detail={projects.find((p) => p.id === task.projectId)?.name}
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
                  )}
                </Waiting>
              )}

              {active.id === 'onboarding' && plan && (
                <>
                  {plans.length > 1 && <CohortPicker plans={plans} value={plan.memberId} onChange={setHire} />}
                  <OnboardingChecklist plan={plan} phases={['Before day 1', 'Week 1']} />
                </>
              )}

              {active.id === 'board' && <TaskBoard tasks={tasks} columns={['Ready', 'Doing', 'Review']} limit={5} onOpen={setOpenTask} onMove={move} />}

              {active.id === 'numbers' && (
                <div className="ob-numbers">
                  {overview ? (
                    <Columns
                      title="Revenue and costs by month"
                      labels={overview.months.map((m) => monthShort(m.month.slice(0, 7)))}
                      format={money}
                      axis={moneyShort}
                      height={250}
                      series={[
                        { id: 'Revenue', label: 'Revenue', color: 'var(--series-ink)', values: overview.months.map((m) => m.revenue) },
                        { id: 'Costs', label: 'Costs', color: 'var(--series-amber)', values: overview.months.map((m) => m.costs) },
                      ]}
                    />
                  ) : (
                    <Bars format={(v) => `${Math.round(v)}%`} max={100} rows={goals.slice(0, 6).map((g) => ({ id: g.id, label: g.title, value: g.progress * 100 }))} />
                  )}
                  <div className="ob-kpis">
                    <Link to={to('work/goals')}><strong>{percent(score?.successRate ?? null)}</strong><span>Goals fully achieved</span></Link>
                    <Link to={to('work/goals')}><strong>{percent(score?.weighted ?? null)}</strong><span>Weighted progress</span></Link>
                    <Link to={to('work/tasks?status=Blocked')}><strong>{blocked}</strong><span>Blockers open now</span></Link>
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
              <motion.button key={v.id} type="button" layout="position" aria-pressed={on} className={`ob-case ${on ? 'is-active' : ''}`} onClick={() => setView(v.id)}>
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
                {[...goals].filter((g) => g.outcome !== 'achieved').sort((a, b) => a.deadline.localeCompare(b.deadline) || a.progress - b.progress).slice(0, 4).map((goal) => (
                  <Row key={goal.id} title={goal.title} detail={`${personName(goal.ownerId)}, ${relativeDay(goal.deadline).toLowerCase()}`} to={to(`work/goals?open=${goal.id}`)} end={<><Meter value={goal.progress} label={goal.title} /><OutcomeBadge goal={goal} /></>} />
                ))}
              </RowList>
            )}
          </Panel>
          {home.data && home.data.followUps.length > 0 && (
            <Panel title="Customers to call" note="You said you would get back to them">
              <RowList>{home.data.followUps.map((f) => <Row key={f.customerId} title={f.name} to={to(`customers/${f.customerId}`)} end={<span className={`ob-due ${f.day < now ? 'is-late' : ''}`}>{f.day < now ? dayShort(f.day) : relativeDay(f.day)}</span>} />)}</RowList>
            </Panel>
          )}
        </div>
        <div className="ob-column">
          {announcements.map((item) => (
            <motion.article key={item.id} className="ob-note" variants={rise}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
              <small>{personName(item.by)}, {dayShort(item.at)}</small>
            </motion.article>
          ))}
          {can('people.manage') && <p><Button tone="quiet" icon={Megaphone} onClick={() => setPosting(true)}>Post an announcement to {company.name}</Button></p>}
        </div>
      </div>

      <TaskDrawer id={openTask} onClose={() => setOpenTask('')} onOpen={setOpenTask} />
      <TaskForm open={adding} onClose={() => setAdding(false)} />
      <Announce open={posting} onClose={() => setPosting(false)} />
      {dialog}
    </Page>
  );
};

export default Today;
