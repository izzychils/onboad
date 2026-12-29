import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { BellRing, ListChecks, Mail, MessageCircle, UserPlus } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { SAMPLE, call } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { OnboardingPlan } from '../../../types/api';
import { day, plural, relativeDay, today } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { Waiting, useAct } from '../../../components/ui/forms';
import { Avatar, AvatarStack, Badge, Button, Empty, Facts, LinkButton, Page, Panel, rise, useParam } from '../../../components/ui/kit';
import { Ring } from '../../../components/ui/charts';
import { CohortPicker, OnboardingChecklist, planProgress } from '../../../components/work/OnboardingParts';

const Onboarding: React.FC = () => {
  const { at, me, can, person, personName } = useWorkspace();
  const { to } = useOrgPath();
  const { act, busy } = useAct();
  const [picked, setPicked] = useParam('who');
  const [nudged, setNudged] = useState<string[]>([]);
  const page = useApi<OnboardingPlan[]>(at('/onboarding'));
  if (!page.data) return <Page title="Onboarding"><Waiting of={page} /></Page>;
  const plans = page.data;
  const plan = plans.find((p) => p.memberId === picked) ?? plans.find((p) => p.memberId === me.id) ?? plans[0];
  if (!plan) {
    return <Page title="Onboarding"><Empty icon={ListChecks} title="Nobody is being onboarded" action={can('people.manage') && <LinkButton to={to('people?new=1')} icon={UserPlus}>Invite someone</LinkButton>}>When someone new joins, their checklist appears here with an owner for every step.</Empty></Page>;
  }
  const hire = person(plan.memberId);
  const progress = planProgress(plan);
  const own = plan.memberId === me.id;
  const next = plan.tasks.filter((t) => !t.done).sort((a, b) => a.due.localeCompare(b.due))[0];
  const lateSteps = plan.tasks.filter((t) => !t.done && t.due < today());
  const totalLate = plans.reduce((n, p) => n + planProgress(p).late, 0);

  const nudge = async () => {
    if (next && (await act(() => call('POST', at(`/onboarding/tasks/${next.id}/remind`), {})))) setNudged((prev) => [...prev, next.id]);
  };
  // The backend emails whoever the step belongs to, and says who that was.
  const mayNudge = !own && next && (can('people.manage') || can('work.all'));
  const contact = person(own ? plan.buddyId : plan.memberId);

  return (
    <Page
      title={own && plans.length === 1 ? 'Your first month' : 'Onboarding'}
      lead={own && plans.length === 1 ? 'Everything you need to settle in, and who is doing it.' : `${plural(plans.length, 'person', 'people')} settling in, ${totalLate === 0 ? 'nothing late' : `${plural(totalLate, 'step')} late`}.`}
      aside={<AvatarStack names={plans.flatMap((p) => [personName(p.memberId), ...(p.buddyId ? [personName(p.buddyId)] : [])]).filter((n, i, a) => a.indexOf(n) === i)} max={5} />}
    >
      {plans.length > 1 && <CohortPicker plans={plans} value={plan.memberId} onChange={setPicked} />}
      <div className="ob-split">
        <Panel><OnboardingChecklist plan={plan} /></Panel>
        <div className="ob-column">
          <Panel>
            <div className="ob-hire">
              <Ring key={plan.memberId} value={progress.share} size={136} label={`${hire?.name} onboarding`} caption={`${progress.done} of ${progress.total}`} />
              <h2>{hire?.name}</h2>
              <p className="ob-muted">{hire?.title}</p>
              <Badge tone={progress.late ? 'warn' : 'good'}>{progress.late ? `${plural(progress.late, 'step')} late` : 'On track'}</Badge>
            </div>
            <Facts items={[['Starts', hire?.startDate ? day(hire.startDate) : 'Not set'], ['Buddy', plan.buddyId ? personName(plan.buddyId) : 'Nobody yet'], ['Manager', hire?.managerId ? personName(hire.managerId) : '-'], ['Department', hire?.department]]} />
          </Panel>
          {next && (
            <motion.div className="ob-note" variants={rise}>
              <h3>Next: {next.title}</h3>
              <p>{next.description}</p>
              <small>{next.owner}, {next.due < today() ? `was due ${day(next.due)}` : relativeDay(next.due).toLowerCase()}</small>
            </motion.div>
          )}
          <Panel title={own ? 'Need a hand?' : 'Keep it moving'}>
            <div className="ob-actions">
              {mayNudge && next && <Button icon={BellRing} disabled={busy || nudged.includes(next.id)} onClick={() => void nudge()}>{nudged.includes(next.id) ? 'Reminder sent' : `Remind ${next.owner === 'New hire' ? 'them' : next.owner}`}</Button>}
              {SAMPLE && contact ? (
                <LinkButton icon={MessageCircle} to={to(`messages?with=${contact.id}`)}>{own ? 'Message your buddy' : `Message ${contact.name.split(' ')[0]}`}</LinkButton>
              ) : contact?.email ? (
                <a className="ob-btn is-glass is-md" href={`mailto:${contact.email}`}><Mail size={16} aria-hidden />{own ? 'Email your buddy' : `Email ${contact.name.split(' ')[0]}`}</a>
              ) : null}
            </div>
            {lateSteps.length > 0 && !own && <p className="ob-muted" style={{ marginTop: '0.8rem' }}>Late: {lateSteps.map((t) => `${t.title} (${t.owner})`).join(', ')}</p>}
          </Panel>
          {plans.length > 1 && (
            <Panel title="Everyone">
              <ul className="ob-links">
                {plans.map((p) => { const s = planProgress(p); return <li key={p.memberId}><Avatar name={personName(p.memberId)} size="sm" /><button type="button" className="ob-link" onClick={() => setPicked(p.memberId)}>{personName(p.memberId)}</button><Badge tone={s.late ? 'warn' : 'good'}>{`${Math.round(s.share * 100)}%`}</Badge></li>; })}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </Page>
  );
};

export default Onboarding;
