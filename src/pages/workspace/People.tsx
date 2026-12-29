import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { KeyRound, Lock, Mail, MessageCircle, Network, Pencil, Plus, Send, Share2, UserPlus, Users } from 'lucide-react';
import { SampleProvider } from '../../context/SampleContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { SAMPLE, call, changed } from '../../lib/api/client';
import { useApi } from '../../lib/api/query';
import type { Member, Offboarded, RoleKey, Roles, Team } from '../../types/api';
import { ROLE_LABEL } from '../../lib/access';
import { day, plural, today } from '../../lib/format';
import { useCreateFlag, useOrgNavigate, useOrgPath } from '../../lib/hooks';
import { FormDialog, Waiting, useAct, useForm } from '../../components/ui/forms';
import { Avatar, AvatarStack, Badge, Button, Empty, Facts, Field, Input, LinkButton, Notice, Page, Panel, Pill, SearchBox, Segmented, Select, TextArea, Toggle, rise, stagger, useParam } from '../../components/ui/kit';
import { Drawer, Modal } from '../../components/ui/overlay';
import { ShareDialog } from '../../components/messages/ShareDialog';

const ROLES = Object.keys(ROLE_LABEL) as RoleKey[];

const MOVED: Record<keyof Offboarded['moved'], [string, string]> = {
  reports: ['person they managed', 'people they managed'], teams: ['team', 'teams'], units: ['unit', 'units'], customers: ['customer', 'customers'],
  projects: ['project', 'projects'], tasks: ['open task', 'open tasks'], goals: ['goal', 'goals'], budgets: ['budget', 'budgets'],
};

/** Everyone, with people who left for those who may see them. */
const useEveryone = (): Member[] => {
  const { at, can, members } = useWorkspace();
  return useApi<Member[]>(can('people.manage') ? at('/members') : null).data ?? members;
};

/* --------------------------------------------------------- changing someone */

const RoleForm: React.FC<{ person: Member; open: boolean; onClose: () => void }> = ({ person, open, onClose }) => {
  const { at, me } = useWorkspace();
  const form = useForm();
  const roles = useApi<Roles>(open ? at('/roles') : null).data;
  const [role, setRole] = useState(person.accessRole);
  useEffect(() => { if (open) setRole(person.accessRole); }, [open, person.accessRole]);
  const picked = roles?.roles.find((r) => r.key === role);
  const save = async () => {
    if (await form.submit(() => call<Member>('PUT', at(`/members/${person.id}/role`), { accessRole: role, version: person.version }))) onClose();
  };
  return (
    <FormDialog open={open} onClose={onClose} title={`Change ${person.name}'s role`} note="It works from their next click." form={form} save="Change role" disabled={role === person.accessRole} onSave={() => void save()}>
      <Field label="Role" error={form.errorOf('accessRole')}>
        <Select value={role} onChange={(e) => setRole(e.target.value as RoleKey)}>
          {ROLES.filter((r) => r !== 'owner' || me.accessRole === 'owner').map((r) => <option key={r} value={r}>{roles?.roles.find((x) => x.key === r)?.name ?? ROLE_LABEL[r]}</option>)}
        </Select>
      </Field>
      {picked && roles && (
        <>
          <p className="ob-muted" style={{ marginTop: '1rem' }}>{picked.permissions.length === 0 ? 'They only see their own work.' : 'They will be able to:'}</p>
          <ul className="ob-list">{roles.permissions.filter((p) => picked.permissions.includes(p.key)).map((p) => <li key={p.key}>{p.label}</li>)}</ul>
        </>
      )}
      {role === 'owner' && <Notice tone="warn">An owner can do everything, in every unit, and can remove other people.</Notice>}
    </FormDialog>
  );
};

const DetailsForm: React.FC<{ person: Member; open: boolean; onClose: () => void }> = ({ person, open, onClose }) => {
  const { at } = useWorkspace();
  const form = useForm();
  const before = { title: person.title, department: person.department, location: person.location, startDate: person.startDate };
  const [draft, setDraft] = useState(before);
  useEffect(() => {
    if (open) setDraft(before);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const save = async () => {
    if (await form.submit(() => call<Member>('PATCH', at(`/members/${person.id}`), { version: person.version, ...changed<typeof before>(before, draft) }))) onClose();
  };
  return (
    <FormDialog open={open} onClose={onClose} title={`Edit ${person.name}`} form={form} save="Save changes" onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Job title" error={form.errorOf('title')}><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
        <Field label="Department" error={form.errorOf('department')}><Input value={draft.department} onChange={(e) => setDraft({ ...draft, department: e.target.value })} /></Field>
        <Field label="Location" error={form.errorOf('location')}><Input value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} /></Field>
        <Field label="First day" hint="Open onboarding steps move with it." error={form.errorOf('startDate')}><Input type="date" value={draft.startDate ?? ''} onChange={(e) => setDraft({ ...draft, startDate: e.target.value || null })} /></Field>
      </div>
    </FormDialog>
  );
};

/* --------------------------------------------------------------- one person */

const PersonDrawer: React.FC<{ id: string; people: Member[]; onClose: () => void; onOpen: (id: string) => void }> = ({ id, people, onClose, onOpen }) => {
  const { at, me, can, units, company, personName, unit } = useWorkspace();
  const { to } = useOrgPath();
  const { act, busy } = useAct();
  const form = useForm();
  const [asking, setAsking] = useState<'' | 'role' | 'details' | 'leave' | 'phone'>('');
  const [reason, setReason] = useState('');
  const [handed, setHanded] = useState<Offboarded | null>(null);
  const teams = useApi<Team[]>(id ? at('/teams') : null).data ?? [];
  const person = people.find((m) => m.id === id);

  if (handed) {
    const moved = (Object.keys(MOVED) as Array<keyof Offboarded['moved']>).filter((key) => handed.moved[key] > 0);
    const close = () => { setHanded(null); onClose(); };
    return (
      <Modal open onClose={close} title={`${handed.member.name} no longer has access`} footer={<Button tone="ink" onClick={close}>Done</Button>}>
        {moved.length === 0 ? <p className="ob-muted">They had no open work to hand over.</p> : (
          <>
            <p>{handed.handedTo ? personName(handed.handedTo) : 'Nobody'} now looks after:</p>
            <ul className="ob-list">{moved.map((key) => <li key={key}>{plural(handed.moved[key], ...MOVED[key])}</li>)}</ul>
          </>
        )}
      </Modal>
    );
  }
  if (!person) return null;

  const first = person.name.split(' ')[0];
  const self = person.id === me.id;
  const here = person.status !== 'offboarded';
  const manage = can('people.manage') && here;
  const mayRole = manage && !self && (person.accessRole !== 'owner' || me.accessRole === 'owner');
  const reports = people.filter((m) => m.managerId === id && m.status === 'active');
  const own = teams.filter((t) => t.memberIds?.includes(id));
  const heir = person.managerId ?? me.id;

  const setUnits = (unitIds: Member['unitIds']) => void act(() => call('PUT', at(`/members/${id}/units`), { unitIds, version: person.version }));
  const leave = async () => {
    const gone = await form.submit(() => call<Offboarded>('POST', at(`/members/${id}/offboard`), { version: person.version, reason: reason.trim() }));
    if (!gone) return;
    setAsking('');
    setHanded(gone);
  };
  const helpPhone = async () => {
    if (await form.submit(() => call('POST', at(`/members/${id}/recover-second-step`), {}))) setAsking('');
  };

  return (
    <>
      <Drawer
        open={Boolean(id)}
        onClose={onClose}
        title={person.name}
        note={person.title}
        footer={!self && here && (
          <>
            {mayRole && <Button onClick={() => { setReason(''); setAsking('leave'); }}>Offboard</Button>}
            {manage && person.status === 'invited' && <Button icon={Send} disabled={busy} onClick={() => void act(() => call('POST', at(`/members/${id}/resend-invite`), {}))}>Send the invitation again</Button>}
            {SAMPLE && person.status === 'active' && <LinkButton tone="ink" icon={MessageCircle} to={to(`messages?with=${person.id}`)}>Message</LinkButton>}
            {!SAMPLE && person.email && <a className="ob-btn is-ink is-md" href={`mailto:${person.email}`}><Mail size={16} aria-hidden />Email</a>}
          </>
        )}
      >
        <div className="ob-person-hero">
          <Avatar name={person.name} photo={person.photo} size="lg" title={false} />
          <div>
            <Badge>{person.status === 'active' ? person.availability : person.status === 'invited' ? 'Invited' : 'Offboarded'}</Badge>
            <p className="ob-muted">{[person.department, person.location].filter(Boolean).join(', ')}</p>
          </div>
        </div>
        <Facts
          items={[
            ...(person.email ? [['Email', person.email], ['Phone', person.phone || 'Not set']] as Array<[string, React.ReactNode]> : []),
            ['Started', person.startDate ? day(person.startDate) : 'Not set'],
            ['Role', ROLE_LABEL[person.accessRole] ?? person.accessRole],
            ['Works across', person.unitIds === 'all' ? 'Every unit' : person.unitIds.map((u) => unit(u)?.name).filter(Boolean).join(', ')],
            ['Manager', person.managerId ? <button key="m" type="button" className="ob-link" onClick={() => onOpen(person.managerId ?? '')}>{personName(person.managerId)}</button> : 'Nobody'],
          ]}
        />
        {!person.email && !company.showContacts && <p className="ob-muted">Your company keeps contact details private.</p>}
        {own.length > 0 && <div className="ob-chips">{own.map((t) => <Pill key={t.id}>{t.name}</Pill>)}</div>}
        {reports.length > 0 && (
          <section>
            <h3 className="ob-h3">Reports to {first}</h3>
            <div className="ob-chips" style={{ marginTop: '0.6rem' }}>{reports.map((r) => <button key={r.id} type="button" className="ob-chip" onClick={() => onOpen(r.id)}>{r.name}</button>)}</div>
          </section>
        )}
        {manage && (
          <section className="ob-form">
            <div className="is-wide ob-actions">
              <Button size="sm" icon={Pencil} onClick={() => setAsking('details')}>Edit details</Button>
              {mayRole && <Button size="sm" onClick={() => setAsking('role')}>Change role</Button>}
              {me.accessRole === 'owner' && !self && person.status === 'active' && <Button size="sm" icon={KeyRound} onClick={() => setAsking('phone')}>Help with a lost phone</Button>}
            </div>
            <Field label="Manager" hint="Being a manager never opens anyone's pay.">
              <Select value={person.managerId ?? ''} disabled={busy} onChange={(e) => void act(() => call('PUT', at(`/members/${id}/manager`), { managerId: e.target.value || null, version: person.version }))}>
                <option value="">Nobody</option>
                {people.filter((m) => m.status === 'active' && m.id !== id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </Field>
            {!self && person.accessRole !== 'owner' && (
              <fieldset className="ob-field is-wide" disabled={busy}>
                <legend className="ob-label">Units they can see</legend>
                <div className="ob-chips">
                  {me.unitIds === 'all' && <button type="button" aria-pressed={person.unitIds === 'all'} className={`ob-chip ${person.unitIds === 'all' ? 'is-on' : ''}`} onClick={() => person.unitIds !== 'all' && setUnits('all')}>Every unit</button>}
                  {units.map((u) => {
                    const now = person.unitIds === 'all' ? [] : person.unitIds;
                    const on = now.includes(u.id);
                    return <button key={u.id} type="button" aria-pressed={on} disabled={on && now.length === 1} title={on && now.length === 1 ? 'Leave at least one unit' : undefined} className={`ob-chip ${on ? 'is-on' : ''}`} onClick={() => setUnits(on ? now.filter((x) => x !== u.id) : [...now, u.id])}>{u.name}</button>;
                  })}
                </div>
              </fieldset>
            )}
          </section>
        )}
      </Drawer>
      {manage && <DetailsForm person={person} open={asking === 'details'} onClose={() => setAsking('')} />}
      {mayRole && <RoleForm person={person} open={asking === 'role'} onClose={() => setAsking('')} />}
      <FormDialog
        open={asking === 'leave'}
        onClose={() => setAsking('')}
        title={`Offboard ${person.name}?`}
        note={`They lose access at once. ${heir === me.id ? 'You take' : `${personName(heir)} takes`} over their open tasks, customers, projects, goals, teams and the people they manage. Their history stays.`}
        form={form}
        save="Offboard"
        danger
        onSave={() => void leave()}
      >
        <Field label="Why are they leaving?" error={form.errorOf('reason')}><TextArea value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>
      </FormDialog>
      <FormDialog
        open={asking === 'phone'}
        onClose={() => setAsking('')}
        title={`Help ${first} sign in again?`}
        note={`Do this only after you spoke to ${first} in person or on a call you made yourself.`}
        form={form}
        save={`Yes, help ${first}`}
        danger
        onSave={() => void helpPhone()}
      >
        <p>We email {first} a link that turns off their second step. Someone who can read their email and knows their password could then get in, so be sure it is really them.</p>
      </FormDialog>
    </>
  );
};

/* ------------------------------------------------------------------- invite */

const InviteForm: React.FC<{ open: boolean; people: Member[]; onClose: () => void }> = ({ open, people, onClose }) => {
  const { at, me, units } = useWorkspace();
  const form = useForm();
  const blank = { name: '', email: '', title: '', department: '', location: '', accessRole: 'staff' as RoleKey, managerId: me.id, startDate: today(), unitIds: (me.unitIds === 'all' ? 'all' : me.unitIds.slice(0, 1)) as Member['unitIds'], onboardingPlan: true };
  const [draft, setDraft] = useState(blank);
  useEffect(() => {
    if (open) setDraft(blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<typeof blank>) => setDraft((prev) => ({ ...prev, ...change }));
  const save = async () => {
    if (!draft.name.trim()) return form.refuse('Enter their name.', 'name');
    if (!/^\S+@\S+\.\S+$/.test(draft.email.trim())) return form.refuse('Enter a full email address.', 'email');
    const saved = await form.submit(() =>
      call<Member>('POST', at('/members'), {
        ...draft, name: draft.name.trim(), email: draft.email.trim(), title: draft.title.trim(), department: draft.department.trim(), location: draft.location.trim(), managerId: draft.managerId || null, startDate: draft.startDate || null,
        unitIds: draft.accessRole === 'owner' ? 'all' : draft.unitIds,
      })
    );
    if (saved) onClose();
  };
  return (
    <FormDialog open={open} onClose={onClose} title="Invite someone" note="They get an email with a link to join." wide form={form} save="Send invitation" onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Full name" error={form.errorOf('name')}><Input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Work email" error={form.errorOf('email')}><Input type="email" value={draft.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        <Field label="Job title" error={form.errorOf('title')}><Input value={draft.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="Department" error={form.errorOf('department')}><Input value={draft.department} onChange={(e) => set({ department: e.target.value })} list="departments" /></Field>
        <datalist id="departments">{Array.from(new Set(people.map((m) => m.department).filter(Boolean))).map((d) => <option key={d} value={d} />)}</datalist>
        <Field label="Role" error={form.errorOf('accessRole')}><Select value={draft.accessRole} onChange={(e) => set({ accessRole: e.target.value as RoleKey })}>{ROLES.filter((r) => r !== 'owner' || me.accessRole === 'owner').map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
        <Field label="Location" error={form.errorOf('location')}><Input value={draft.location} onChange={(e) => set({ location: e.target.value })} /></Field>
        <Field label="Manager" error={form.errorOf('managerId')}><Select value={draft.managerId} onChange={(e) => set({ managerId: e.target.value })}><option value="">Nobody</option>{people.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="First day" error={form.errorOf('startDate')}><Input type="date" value={draft.startDate} onChange={(e) => set({ startDate: e.target.value })} /></Field>
        {draft.accessRole !== 'owner' && (
          <fieldset className="ob-field is-wide">
            <legend className="ob-label">Units they can see</legend>
            <div className="ob-chips">
              {me.unitIds === 'all' && <button type="button" aria-pressed={draft.unitIds === 'all'} className={`ob-chip ${draft.unitIds === 'all' ? 'is-on' : ''}`} onClick={() => set({ unitIds: 'all' })}>Every unit</button>}
              {units.map((u) => {
                const now = draft.unitIds === 'all' ? [] : draft.unitIds;
                const on = now.includes(u.id);
                return <button key={u.id} type="button" aria-pressed={on} disabled={on && now.length === 1} className={`ob-chip ${on ? 'is-on' : ''}`} onClick={() => set({ unitIds: on ? now.filter((x) => x !== u.id) : [...now, u.id] })}>{u.name}</button>;
              })}
            </div>
            {form.errorOf('unitIds') && <small className="ob-problem">{form.errorOf('unitIds')}</small>}
          </fieldset>
        )}
        <div className="ob-switch is-wide"><span>Create their onboarding checklist<small>12 steps, dated from their first day</small></span><Toggle label="Create their onboarding checklist" checked={draft.onboardingPlan} onChange={(onboardingPlan) => set({ onboardingPlan })} /></div>
      </div>
    </FormDialog>
  );
};

/* ---------------------------------------------------------------- org chart */

const Branch: React.FC<{ person: Member; people: Member[]; onOpen: (id: string) => void; depth: number }> = ({ person, people, onOpen, depth }) => {
  const reports = people.filter((m) => m.managerId === person.id);
  return (
    <li>
      <motion.button type="button" className="ob-org-card" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: depth * 0.12, duration: 0.4, ease: [0.22, 1, 0.36, 1] }} whileHover={{ y: -3 }} onClick={() => onOpen(person.id)}>
        <Avatar name={person.name} photo={person.photo} title={false} />
        <strong>{person.name}</strong>
        <small>{person.title}</small>
      </motion.button>
      {reports.length > 0 && <ul>{reports.map((r) => <Branch key={r.id} person={r} people={people} onOpen={onOpen} depth={depth + 1} />)}</ul>}
    </li>
  );
};

/* -------------------------------------------------------------------- teams */

interface TeamDraft {
  name: string;
  purpose: string;
  leadId: string;
  privacy: Team['privacy'];
  incomingShares: 'allow' | 'approval' | 'blocked';
  memberIds: string[];
}

const TeamForm: React.FC<{ team: Team | 'new' | null; onClose: () => void }> = ({ team, onClose }) => {
  const { at, me, members } = useWorkspace();
  const form = useForm();
  const old = team === 'new' ? null : team;
  const start = (): TeamDraft => ({ name: old?.name ?? '', purpose: old?.purpose ?? '', leadId: old?.leadId ?? me.id, privacy: old?.privacy ?? 'open', incomingShares: old?.incomingShares ?? 'allow', memberIds: old?.memberIds ?? [me.id] });
  const [draft, setDraft] = useState<TeamDraft>(start);
  useEffect(() => {
    if (team) setDraft(start());
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team]);
  const set = (change: Partial<TeamDraft>) => setDraft((prev) => ({ ...prev, ...change }));
  const people = members.filter((m) => m.status === 'active');
  const save = async () => {
    if (!draft.name.trim()) return form.refuse('Give the team a name.', 'name');
    const body = { ...draft, name: draft.name.trim(), memberIds: Array.from(new Set([draft.leadId, ...draft.memberIds])) };
    const saved = await form.submit(() => (old ? call<Team>('PATCH', at(`/teams/${old.id}`), { version: old.version, ...changed<TeamDraft>(start(), body) }) : call<Team>('POST', at('/teams'), body)));
    if (saved) onClose();
  };
  return (
    <FormDialog open={team !== null} onClose={onClose} title={old ? `Edit ${old.name}` : 'New team'} form={form} save={old ? 'Save changes' : 'Create team'} onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Name" wide error={form.errorOf('name')}><Input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="What is it for?" wide error={form.errorOf('purpose')}><TextArea value={draft.purpose} onChange={(e) => set({ purpose: e.target.value })} /></Field>
        <Field label="Lead" error={form.errorOf('leadId')}><Select value={draft.leadId} onChange={(e) => set({ leadId: e.target.value })}>{people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Who can see it"><Select value={draft.privacy} onChange={(e) => set({ privacy: e.target.value as Team['privacy'] })}><option value="open">Open: anyone can look in</option><option value="private">Private: a locked tile</option><option value="hidden">Hidden: not listed</option></Select></Field>
        <Field label="Messages shared from outside" wide><Select value={draft.incomingShares} onChange={(e) => set({ incomingShares: e.target.value as TeamDraft['incomingShares'] })}><option value="allow">Arrive straight away</option><option value="approval">Wait for the lead to accept</option><option value="blocked">Not accepted</option></Select></Field>
        <fieldset className="ob-field is-wide">
          <legend className="ob-label">Members</legend>
          <div className="ob-chips">{people.map((m) => { const on = draft.memberIds.includes(m.id) || m.id === draft.leadId; return <button key={m.id} type="button" aria-pressed={on} disabled={m.id === draft.leadId} className={`ob-chip ${on ? 'is-on' : ''}`} onClick={() => set({ memberIds: on ? draft.memberIds.filter((x) => x !== m.id) : [...draft.memberIds, m.id] })}>{m.name}</button>; })}</div>
        </fieldset>
      </div>
    </FormDialog>
  );
};

const ORDER = { member: 0, open: 1, locked: 2 };

const Teams: React.FC = () => {
  const { at, me, can, personName } = useWorkspace();
  const { to } = useOrgPath();
  const [editing, setEditing] = useState<Team | 'new' | null>(null);
  const [sharing, setSharing] = useState<Team | null>(null);
  const query = useApi<Team[]>(at('/teams'));
  const teams = [...(query.data ?? [])].sort((a, b) => ORDER[a.access] - ORDER[b.access] || a.name.localeCompare(b.name));
  return (
    <>
      {can('people.manage') && <div><Button icon={Plus} onClick={() => setEditing('new')}>New team</Button></div>}
      <Waiting of={query}>
        {teams.length === 0 && <Empty icon={Users} title="No teams yet">A team groups people from any department who work on the same thing.</Empty>}
        <motion.div className="ob-tiles" initial="hidden" animate="show" variants={stagger}>
          {teams.map((team) =>
            team.access === 'locked' ? (
              <motion.article key={team.id} className="ob-tile is-locked" variants={rise}>
                <motion.span className="ob-lock" whileHover={{ rotate: [0, -8, 8, -4, 0] }} transition={{ duration: 0.45 }}><Lock size={18} aria-hidden /></motion.span>
                <h2>{team.name}</h2>
                <p>Private team</p>
                {SAMPLE && <Button size="sm" icon={Share2} onClick={() => setSharing(team)}>Send a message</Button>}
              </motion.article>
            ) : (
              <motion.article key={team.id} className="ob-tile" variants={rise} whileHover={{ y: -4 }}>
                <header>{team.access === 'member' ? <Badge tone="ink">Your team</Badge> : <Badge>Open</Badge>}{team.privacy !== 'open' && <Lock size={14} aria-label="Private" />}</header>
                <h2>{team.name}</h2>
                <p>{team.purpose}</p>
                <p className="ob-muted">{team.leadId ? `Led by ${personName(team.leadId)}` : 'No lead yet'}</p>
                <footer>
                  <AvatarStack names={(team.memberIds ?? []).map(personName)} max={3} />
                  <span className="ob-tile-actions">
                    {(team.leadId === me.id || can('people.manage')) && <Button size="sm" tone="quiet" icon={Pencil} aria-label={`Edit ${team.name}`} onClick={() => setEditing(team)} />}
                    {SAMPLE && (team.access === 'member' ? <LinkButton size="sm" icon={MessageCircle} to={to(`messages?team=${team.id}`)}>Chat</LinkButton> : <Button size="sm" icon={Share2} onClick={() => setSharing(team)}>Message</Button>)}
                  </span>
                </footer>
              </motion.article>
            )
          )}
        </motion.div>
      </Waiting>
      <TeamForm team={editing} onClose={() => setEditing(null)} />
      {SAMPLE && sharing && <SampleProvider><ShareDialog open onClose={() => setSharing(null)} teamId={sharing.id} /></SampleProvider>}
    </>
  );
};

/* --------------------------------------------------------------------- page */

const People: React.FC = () => {
  const { can } = useWorkspace();
  const { pathname } = useLocation();
  const go = useOrgNavigate();
  const everyone = useEveryone();
  const [layout, setLayout] = useParam('view', 'directory');
  const [open, setOpen] = useParam('open');
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('all');
  const [inviting, setInviting] = useCreateFlag(can('people.manage'));
  const tab = pathname.endsWith('/teams') ? 'teams' : layout;
  const active = everyone.filter((m) => m.status !== 'offboarded');
  const past = everyone.filter((m) => m.status === 'offboarded');
  const departments = Array.from(new Set(active.map((m) => m.department).filter(Boolean))).sort();
  const shown = active.filter((m) => (department === 'all' || m.department === department) && `${m.name} ${m.title} ${m.department} ${m.location}`.toLowerCase().includes(query.trim().toLowerCase()));
  const roots = active.filter((m) => !m.managerId || !active.some((x) => x.id === m.managerId));

  return (
    <Page title="People" lead={`${plural(active.length, 'person', 'people')}${departments.length ? ` across ${plural(departments.length, 'department')}` : ''}.`} aside={can('people.manage') && <Button tone="ink" icon={UserPlus} onClick={() => setInviting(true)}>Invite</Button>}>
      <div className="ob-toolbar">
        <Segmented label="View" value={tab} onChange={(id) => (id === 'teams' ? go('people/teams') : tab === 'teams' ? go(`people${id === 'directory' ? '' : `?view=${id}`}`) : setLayout(id))} options={[{ id: 'directory', label: 'Directory', icon: Users }, { id: 'chart', label: 'Org chart', icon: Network }, { id: 'teams', label: 'Teams', icon: Lock }]} />
        {tab === 'directory' && (
          <>
            <SearchBox value={query} onChange={setQuery} placeholder="Find a person" />
            <Select aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)}><option value="all">Every department</option>{departments.map((d) => <option key={d}>{d}</option>)}</Select>
          </>
        )}
      </div>
      {tab === 'teams' && <Teams />}
      {tab === 'chart' && <div className="ob-org" tabIndex={0} aria-label="Organisation chart"><ul>{roots.map((r) => <Branch key={r.id} person={r} people={active} onOpen={setOpen} depth={0} />)}</ul></div>}
      {tab === 'directory' && (
        shown.length === 0 ? <Empty icon={Users} title="Nobody matches">Try a name, a job title or a city.</Empty> : (
          <motion.div className="ob-people" variants={stagger}>
            {shown.map((m) => (
              <motion.button key={m.id} type="button" variants={rise} whileHover={{ y: -4 }} onClick={() => setOpen(m.id)}>
                <span className={`ob-presence is-${m.status === 'invited' ? 'invited' : m.availability.toLowerCase().replace(/ /g, '-')}`}><Avatar name={m.name} photo={m.photo} size="lg" title={false} /></span>
                <strong>{m.name}</strong>
                <span>{m.title}</span>
                <small>{[m.status === 'invited' ? 'Invited' : m.availability, m.location].filter(Boolean).join(', ')}</small>
              </motion.button>
            ))}
          </motion.div>
        )
      )}
      {tab === 'directory' && past.length > 0 && <Panel title="Left the company"><div className="ob-chips">{past.map((m) => <button key={m.id} type="button" className="ob-chip" onClick={() => setOpen(m.id)}>{m.name}</button>)}</div></Panel>}
      {tab === 'chart' && can('people.manage') && <Notice>Open a person to change who they report to. Onboad stops any change that would make two people manage each other.</Notice>}
      <PersonDrawer id={open} people={everyone} onClose={() => setOpen('')} onOpen={setOpen} />
      <InviteForm open={inviting} people={active} onClose={() => setInviting(false)} />
    </Page>
  );
};

export default People;
