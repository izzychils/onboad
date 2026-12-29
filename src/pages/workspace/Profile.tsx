import React, { useRef, useState } from 'react';
import { ImagePlus, ShieldCheck, Trash2, Wallet } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { SAMPLE, call } from '../../lib/api/client';
import { useApi } from '../../lib/api/query';
import type { Availability, GoalsPage, OnboardingPlan, Task, Team } from '../../types/api';
import { ROLE_LABEL } from '../../lib/access';
import { day, percent, relativeDay } from '../../lib/format';
import { useOrgPath } from '../../lib/hooks';
import { FormDialog, useAct, useForm } from '../../components/ui/forms';
import { Avatar, Badge, Button, Facts, Field, Input, LinkButton, Meter, Page, Panel, Pill, Row, RowList, Select, Stat, Stats } from '../../components/ui/kit';
import { planProgress } from '../../components/work/OnboardingParts';
import { DueText, byDue } from '../../components/work/TaskParts';

const AVAILABILITY: Availability[] = ['Available', 'In a meeting', 'Away', 'On leave'];

const Profile: React.FC = () => {
  const { at, me, personName, unit, filters } = useWorkspace();
  const { to } = useOrgPath();
  const { act, busy } = useAct();
  const form = useForm();
  const picker = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ phone: '', location: '' });
  const [problem, setProblem] = useState('');

  const teams = (useApi<Team[]>(at('/teams')).data ?? []).filter((t) => t.access === 'member');
  const goals = (useApi<GoalsPage>(at(`/goals?quarter=${filters.quarter}`)).data?.goals ?? []).filter((g) => g.ownerId === me.id);
  const mine = useApi<Task[]>(at(`/tasks?assignee=${me.id}`)).data ?? [];
  const plan = useApi<OnboardingPlan[]>(at('/onboarding')).data?.find((p) => p.memberId === me.id);
  const tasks = mine.filter((t) => t.status !== 'Done').sort(byDue);
  const finished = mine.length - tasks.length;

  const edit = () => {
    setDraft({ phone: me.phone ?? '', location: me.location });
    setEditing(true);
  };
  const save = async () => {
    if (await form.submit(() => call('PATCH', at('/profile'), draft))) setEditing(false);
  };
  const upload = (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return setProblem('Use a PNG, JPG or WebP picture.');
    if (file.size > 5 * 1024 * 1024) return setProblem('Keep the picture under 5 MB.');
    setProblem('');
    const body = new FormData();
    body.append('file', file);
    void act(() => call('PUT', at('/profile/photo'), body));
  };

  return (
    <Page title="Your profile" lead="What people see when they open your name." aside={<><LinkButton icon={ShieldCheck} to="/account/security">Password and security</LinkButton><Button onClick={edit}>Edit details</Button></>}>
      <Panel>
        <div className="ob-profile">
          <Avatar name={me.name} photo={me.photo} size="lg" title={false} />
          <div className="ob-profile-name">
            <h2>{me.name}</h2>
            <p>{[me.title, me.department].filter(Boolean).join(', ')}</p>
            <div className="ob-actions">
              <Button size="sm" icon={ImagePlus} disabled={busy} onClick={() => picker.current?.click()}>{me.photo ? 'Change picture' : 'Add a picture'}</Button>
              {me.photo && <Button size="sm" tone="quiet" icon={Trash2} disabled={busy} onClick={() => void act(() => call('DELETE', at('/profile/photo')))}>Remove</Button>}
              <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
            {problem && <small className="ob-problem" role="alert">{problem}</small>}
          </div>
          <Field label="Right now I am">
            <Select value={me.availability} disabled={busy} onChange={(e) => void act(() => call('PATCH', at('/profile'), { availability: e.target.value }))}>
              {AVAILABILITY.map((a) => <option key={a}>{a}</option>)}
            </Select>
          </Field>
        </div>
        <Facts items={[['Email', me.email ?? 'Not shown'], ['Phone', me.phone || 'Not set'], ['Location', me.location || 'Not set'], ['Started', me.startDate ? day(me.startDate) : 'Not set'], ['Manager', me.managerId ? personName(me.managerId) : 'Nobody'], ['Role', ROLE_LABEL[me.accessRole] ?? me.accessRole], ['Works across', me.unitIds === 'all' ? 'Every unit' : me.unitIds.map((u) => unit(u)?.name).filter(Boolean).join(', ')]]} />
      </Panel>
      <Stats>
        <Stat label="Open tasks" value={String(tasks.length)} note={`${tasks.filter((t) => t.late).length} late`} to={to('work/tasks?who=mine')} />
        <Stat label="Finished" value={String(finished)} note="in the last 30 days" />
        <Stat label="Goals you own" value={String(goals.length)} note={goals.length ? `${percent(goals.reduce((n, g) => n + g.progress, 0) / goals.length)} of the way on average` : 'none this quarter'} to={to('work/goals')} />
        {plan && <Stat label="Onboarding" value={percent(planProgress(plan).share)} note={`${planProgress(plan).done} of ${planProgress(plan).total} steps`} to={to('work/onboarding')} />}
      </Stats>
      <div className="ob-half">
        <Panel title="Next up">
          {tasks.length ? <RowList>{tasks.slice(0, 5).map((t) => <Row key={t.id} title={t.title} to={to(`work/tasks?open=${t.id}`)} end={<><DueText task={t} /><Badge>{t.status}</Badge></>} />)}</RowList> : <p className="ob-muted">Nothing on your list.</p>}
        </Panel>
        <Panel title="Your goals">
          {goals.length ? <RowList>{goals.map((g) => <Row key={g.id} title={g.title} detail={relativeDay(g.deadline)} to={to(`work/goals?open=${g.id}`)} end={<Meter value={g.progress} label={g.title} />} />)}</RowList> : <p className="ob-muted">You do not own a goal this quarter.</p>}
        </Panel>
        <Panel title="Your teams">
          {teams.length ? <div className="ob-chips">{teams.map((t) => <Pill key={t.id}>{t.name}</Pill>)}</div> : <p className="ob-muted">You are not on a team yet.</p>}
        </Panel>
        {SAMPLE && (
          <Panel title="Your pay" note="Only you and payroll can see this">
            <LinkButton icon={Wallet} to={to('finance/my-pay')}>See your pay</LinkButton>
          </Panel>
        )}
      </div>
      <FormDialog open={editing} onClose={() => setEditing(false)} title="Edit your details" form={form} save="Save" onSave={() => void save()}>
        <div className="ob-form">
          <Field label="Phone" error={form.errorOf('phone')}><Input type="tel" value={draft.phone} maxLength={120} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></Field>
          <Field label="Location" error={form.errorOf('location')}><Input value={draft.location} maxLength={120} onChange={(e) => setDraft({ ...draft, location: e.target.value })} /></Field>
        </div>
        <p className="ob-muted">HR changes your job title, role and manager.</p>
      </FormDialog>
    </Page>
  );
};

export default Profile;
