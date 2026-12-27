import React, { useState } from 'react';
import { Wallet } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { Member } from '../../types/workspace';
import { ROLE_LABEL } from '../../lib/access';
import { day, patch, percent, plural, relativeDay, today } from '../../lib/format';
import { attainment } from '../../lib/goals';
import { useOrgPath } from '../../lib/hooks';
import { Avatar, Badge, Button, Facts, Field, Input, LinkButton, Meter, Page, Panel, Pill, Row, RowList, Select, Stat, Stats } from '../../components/ui/kit';
import { Modal } from '../../components/ui/overlay';
import { planProgress } from '../../components/work/OnboardingParts';
import { DueText } from '../../components/work/TaskParts';

const Profile: React.FC = () => {
  const { me, view, act, personName, unit, filters } = useWorkspace();
  const { to } = useOrgPath();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ phone: me.phone, location: me.location });
  const teams = view.teams.filter((t) => t.memberIds.includes(me.id));
  const goals = view.goals.filter((g) => g.ownerId === me.id && g.quarter === filters.quarter);
  const tasks = view.tasks.filter((t) => t.assigneeId === me.id && t.status !== 'Done').sort((a, b) => a.due.localeCompare(b.due));
  const finished = view.tasks.filter((t) => t.assigneeId === me.id && t.status === 'Done').length;
  const plan = view.onboarding.find((p) => p.memberId === me.id);

  return (
    <Page title="Your profile" lead="What people see when they open your name." aside={<Button onClick={() => { setDraft({ phone: me.phone, location: me.location }); setEditing(true); }}>Edit details</Button>}>
      <Panel>
        <div className="ob-profile">
          <Avatar name={me.name} size="lg" title={false} />
          <div className="ob-profile-name">
            <h2>{me.name}</h2>
            <p>{me.title}, {me.department}</p>
          </div>
          <Field label="Right now I am">
            <Select value={me.availability} onChange={(e) => act('Changed availability', e.target.value, (data) => ({ ...data, members: patch(data.members, me.id, { availability: e.target.value as Member['availability'] }) }))}>
              {['Available', 'In a meeting', 'Away', 'On leave'].map((a) => <option key={a}>{a}</option>)}
            </Select>
          </Field>
        </div>
        <Facts items={[['Email', me.email], ['Phone', me.phone || 'Not set'], ['Location', me.location], ['Started', day(me.startDate)], ['Manager', me.managerId ? personName(me.managerId) : 'Nobody'], ['Role', ROLE_LABEL[me.accessRole]], ['Works across', me.unitIds === 'all' ? 'Every unit' : me.unitIds.map((u) => unit(u)?.name).join(', ')]]} />
      </Panel>
      <Stats>
        <Stat label="Open tasks" value={String(tasks.length)} note={`${tasks.filter((t) => t.due < today()).length} late`} to={to('work/tasks?who=mine')} />
        <Stat label="Finished" value={String(finished)} note="tasks so far" />
        <Stat label="Goals you own" value={String(goals.length)} note={goals.length ? `${percent(goals.reduce((n, g) => n + attainment(g), 0) / goals.length)} of the way on average` : 'none this quarter'} to={to('work/goals')} />
        {plan && <Stat label="Onboarding" value={percent(planProgress(plan).share)} note={`${planProgress(plan).done} of ${planProgress(plan).total} steps`} to={to('work/onboarding')} />}
      </Stats>
      <div className="ob-half">
        <Panel title="Next up">
          {tasks.length ? <RowList>{tasks.slice(0, 5).map((t) => <Row key={t.id} title={t.title} to={to(`work/tasks?open=${t.id}`)} end={<><DueText task={t} /><Badge>{t.status}</Badge></>} />)}</RowList> : <p className="ob-muted">Nothing on your list.</p>}
        </Panel>
        <Panel title="Your goals">
          {goals.length ? <RowList>{goals.map((g) => <Row key={g.id} title={g.title} detail={relativeDay(g.deadline)} to={to(`work/goals?open=${g.id}`)} end={<Meter value={attainment(g)} label={g.title} />} />)}</RowList> : <p className="ob-muted">You do not own a goal this quarter.</p>}
        </Panel>
        <Panel title="Your teams">
          {teams.length ? <div className="ob-chips">{teams.map((t) => <Pill key={t.id}>{t.name}</Pill>)}</div> : <p className="ob-muted">You are not on a team yet.</p>}
        </Panel>
        <Panel title="Your pay" note="Only you and payroll can see this">
          <LinkButton icon={Wallet} to={to('finance/my-pay')}>{`See ${plural(view.payrollRuns.filter((r) => r.lines.some((l) => l.memberId === me.id)).length, 'pay record')}`}</LinkButton>
        </Panel>
      </div>
      <Modal open={editing} onClose={() => setEditing(false)} title="Edit your details" footer={<><Button onClick={() => setEditing(false)}>Cancel</Button><Button tone="ink" onClick={() => { if (act('Edited their profile', me.name, (data) => ({ ...data, members: patch(data.members, me.id, draft) }), 'Details saved')) setEditing(false); }}>Save</Button></>}>
        <div className="ob-form">
          <Field label="Phone"><Input type="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></Field>
          <Field label="Location"><Input value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} /></Field>
        </div>
        <p className="ob-muted">HR changes your job title, role and manager.</p>
      </Modal>
    </Page>
  );
};

export default Profile;
