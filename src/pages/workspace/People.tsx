import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Lock, MessageCircle, Network, Pencil, Plus, Share2, UserPlus, Users } from 'lucide-react';
import { ActionError, useWorkspace } from '../../context/WorkspaceContext';
import { onboardingPlan } from '../../data/seedPeople';
import type { AccessRole, Member, Team } from '../../types/workspace';
import { ROLE_LABEL, createsCycle, teamVisibility } from '../../lib/access';
import { day, patch, plural, today, uid } from '../../lib/format';
import { useCreateFlag, useOrgNavigate, useOrgPath } from '../../lib/hooks';
import { Avatar, AvatarStack, Badge, Button, Empty, Facts, Field, Input, LinkButton, Notice, Page, Panel, Pill, SearchBox, Segmented, Select, TextArea, Toggle, rise, stagger, useParam } from '../../components/ui/kit';
import { Drawer, Modal, ReasonDialog } from '../../components/ui/overlay';
import { ShareDialog } from '../../components/messages/ShareDialog';

const ROLES = Object.keys(ROLE_LABEL) as AccessRole[];

/* --------------------------------------------------------------- one person */

const PersonDrawer: React.FC<{ id: string; onClose: () => void; onOpen: (id: string) => void }> = ({ id, onClose, onOpen }) => {
  const { view, me, can, act, personName, unit } = useWorkspace();
  const { to } = useOrgPath();
  const [leaving, setLeaving] = useState(false);
  const person = view.members.find((m) => m.id === id);
  if (!person) return null;
  const manage = can('people.manage') && person.status !== 'offboarded';
  const reports = view.members.filter((m) => m.managerId === id && m.status === 'active');
  const teams = view.teams.filter((t) => t.memberIds.includes(id));
  const owners = view.members.filter((m) => m.accessRole === 'owner' && m.status === 'active');

  const setRole = (accessRole: AccessRole) =>
    act('Changed a role', `${person.name} to ${ROLE_LABEL[accessRole]}`, (data) => {
      if (person.id === me.id) throw new ActionError('Someone else has to change your own role.');
      if (accessRole === 'owner' && me.accessRole !== 'owner') throw new ActionError('Only an owner can make someone else an owner.');
      if (person.accessRole === 'owner' && owners.length === 1) throw new ActionError('Every company needs at least one owner.');
      return { ...data, members: patch(data.members, id, { accessRole }) };
    }, 'Role changed. It applies straight away');

  const setManager = (managerId: string | null) =>
    act('Changed a manager', person.name, (data) => {
      if (createsCycle(data.members, id, managerId)) throw new ActionError(`${personName(managerId ?? '')} already reports to ${person.name}, so this would go round in a circle.`);
      return { ...data, members: patch(data.members, id, { managerId }) };
    }, 'Manager changed');

  return (
    <>
      <Drawer
        open={Boolean(id)}
        onClose={onClose}
        title={person.name}
        note={person.title}
        footer={person.id !== me.id && person.status === 'active' && (
          <>
            {manage && <Button onClick={() => setLeaving(true)}>Offboard</Button>}
            <LinkButton tone="ink" icon={MessageCircle} to={to(`messages?with=${person.id}`)}>Message</LinkButton>
          </>
        )}
      >
        <div className="ob-person-hero">
          <Avatar name={person.name} size="lg" title={false} />
          <div>
            <Badge>{person.status === 'active' ? person.availability : person.status === 'invited' ? 'Invited' : 'Offboarded'}</Badge>
            <p className="ob-muted">{person.department}, {person.location}</p>
          </div>
        </div>
        <Facts
          items={[
            ...(view.org.showContacts ? [['Email', person.email], ['Phone', person.phone]] as Array<[string, React.ReactNode]> : []),
            ['Started', day(person.startDate)],
            ['Role', ROLE_LABEL[person.accessRole]],
            ['Works across', person.unitIds === 'all' ? 'Every unit' : person.unitIds.map((u) => unit(u)?.name).filter(Boolean).join(', ')],
            ['Manager', person.managerId ? <button key="m" type="button" className="ob-link" onClick={() => onOpen(person.managerId ?? '')}>{personName(person.managerId)}</button> : 'Nobody'],
          ]}
        />
        {teams.length > 0 && <div className="ob-chips">{teams.map((t) => <Pill key={t.id}>{t.name}</Pill>)}</div>}
        {reports.length > 0 && (
          <section>
            <h3 className="ob-h3">Reports to {person.name.split(' ')[0]}</h3>
            <div className="ob-chips" style={{ marginTop: '0.6rem' }}>{reports.map((r) => <button key={r.id} type="button" className="ob-chip" onClick={() => onOpen(r.id)}>{r.name}</button>)}</div>
          </section>
        )}
        {manage && (
          <section className="ob-form">
            <Field label="Role" hint="Decides which pages and actions they get."><Select value={person.accessRole} disabled={person.id === me.id} onChange={(e) => setRole(e.target.value as AccessRole)}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
            <Field label="Manager" hint="Being a manager never opens anyone's pay."><Select value={person.managerId ?? ''} onChange={(e) => setManager(e.target.value || null)}><option value="">Nobody</option>{view.members.filter((m) => m.status === 'active' && m.id !== id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
            <fieldset className="ob-field is-wide">
              <legend className="ob-label">Units they can see</legend>
              <div className="ob-chips">
                <button type="button" aria-pressed={person.unitIds === 'all'} className={`ob-chip ${person.unitIds === 'all' ? 'is-on' : ''}`} onClick={() => act('Changed unit access', person.name, (data) => ({ ...data, members: patch(data.members, id, { unitIds: 'all' }) }))}>Every unit</button>
                {view.units.map((u) => {
                  const on = person.unitIds !== 'all' && person.unitIds.includes(u.id);
                  return <button key={u.id} type="button" aria-pressed={on} className={`ob-chip ${on ? 'is-on' : ''}`} onClick={() => act('Changed unit access', person.name, (data) => {
                    const now = person.unitIds === 'all' ? [] : person.unitIds;
                    const unitIds = on ? now.filter((x) => x !== u.id) : [...now, u.id];
                    if (unitIds.length === 0) throw new ActionError('Leave at least one unit, or offboard them instead.');
                    return { ...data, members: patch(data.members, id, { unitIds }) };
                  })}>{u.name}</button>;
                })}
              </div>
            </fieldset>
          </section>
        )}
      </Drawer>
      <ReasonDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title={`Offboard ${person.name}?`}
        note={`They lose access at once and leave every team. Their open tasks and direct reports move to ${person.managerId ? personName(person.managerId) : 'you'}. Their history stays.`}
        confirm="Offboard"
        danger
        onConfirm={(reason) =>
          act('Offboarded someone', `${person.name}: ${reason}`, (data) => {
            if (person.accessRole === 'owner' && owners.length === 1) throw new ActionError('Make someone else an owner first.');
            const heir = person.managerId ?? me.id;
            return {
              ...data,
              members: data.members.map((m) => (m.id === id ? { ...m, status: 'offboarded' } : m.managerId === id ? { ...m, managerId: person.managerId } : m)),
              teams: data.teams.map((t) => ({ ...t, memberIds: t.memberIds.filter((x) => x !== id), leadId: t.leadId === id ? heir : t.leadId })),
              tasks: data.tasks.map((t) => (t.assigneeId === id && t.status !== 'Done' ? { ...t, assigneeId: heir } : t)),
              onboarding: data.onboarding.filter((p) => p.memberId !== id),
            };
          }, `${person.name} no longer has access`)
        }
      />
    </>
  );
};

/* ------------------------------------------------------------------- invite */

const InviteForm: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { view, me, act } = useWorkspace();
  const blank = { name: '', email: '', title: '', department: '', location: 'Lagos', accessRole: 'staff' as AccessRole, managerId: me.id, startDate: today(), unitId: 'all', plan: true };
  const [draft, setDraft] = useState(blank);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (open) { setDraft(blank); setTried(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<typeof blank>) => setDraft((prev) => ({ ...prev, ...change }));
  const badEmail = !/^\S+@\S+\.\S+$/.test(draft.email);
  const save = () => {
    setTried(true);
    if (!draft.name.trim() || badEmail || !draft.title.trim()) return;
    const ok = act('Invited someone', draft.name, (data) => {
      if (data.members.some((m) => m.email.toLowerCase() === draft.email.trim().toLowerCase())) throw new ActionError('Someone already uses that email.');
      if (draft.accessRole === 'owner' && me.accessRole !== 'owner') throw new ActionError('Only an owner can invite another owner.');
      const id = uid('u');
      const member: Member = {
        id, name: draft.name.trim(), email: draft.email.trim(), phone: '', title: draft.title.trim(), department: draft.department.trim() || 'General', accessRole: draft.accessRole, unitIds: draft.unitId === 'all' ? 'all' : [draft.unitId],
        managerId: draft.managerId || null, location: draft.location, availability: 'Available', startDate: draft.startDate, status: 'invited',
      };
      return { ...data, members: [...data.members, member], onboarding: draft.plan ? [...data.onboarding, onboardingPlan(id, draft.managerId || me.id, draft.startDate)] : data.onboarding };
    }, `${draft.name.trim()} added. Emails are not sent from this sample workspace`);
    if (ok) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Invite someone" wide footer={<><Button onClick={onClose}>Cancel</Button><Button tone="ink" onClick={save}>Add person</Button></>}>
      <div className="ob-form">
        <Field label="Full name" error={tried && !draft.name.trim() ? 'Enter their name' : undefined}><Input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Work email" error={tried && badEmail ? 'Enter a full email address' : undefined}><Input type="email" value={draft.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        <Field label="Job title" error={tried && !draft.title.trim() ? 'Enter a job title' : undefined}><Input value={draft.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="Department"><Input value={draft.department} onChange={(e) => set({ department: e.target.value })} list="departments" /></Field>
        <datalist id="departments">{Array.from(new Set(view.members.map((m) => m.department))).map((d) => <option key={d} value={d} />)}</datalist>
        <Field label="Role"><Select value={draft.accessRole} onChange={(e) => set({ accessRole: e.target.value as AccessRole })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
        <Field label="Unit"><Select value={draft.unitId} onChange={(e) => set({ unitId: e.target.value })}><option value="all">Every unit</option>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Manager"><Select value={draft.managerId} onChange={(e) => set({ managerId: e.target.value })}>{view.members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="First day"><Input type="date" value={draft.startDate} onChange={(e) => e.target.value && set({ startDate: e.target.value })} /></Field>
        <div className="ob-switch is-wide"><span>Create their onboarding checklist<small>12 steps, dated from their first day</small></span><Toggle label="Create their onboarding checklist" checked={draft.plan} onChange={(plan) => set({ plan })} /></div>
      </div>
    </Modal>
  );
};

/* ---------------------------------------------------------------- org chart */

const Branch: React.FC<{ person: Member; people: Member[]; onOpen: (id: string) => void; depth: number }> = ({ person, people, onOpen, depth }) => {
  const reports = people.filter((m) => m.managerId === person.id);
  return (
    <li>
      <motion.button type="button" className="ob-org-card" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: depth * 0.12, duration: 0.4, ease: [0.22, 1, 0.36, 1] }} whileHover={{ y: -3 }} onClick={() => onOpen(person.id)}>
        <Avatar name={person.name} title={false} />
        <strong>{person.name}</strong>
        <small>{person.title}</small>
      </motion.button>
      {reports.length > 0 && <ul>{reports.map((r) => <Branch key={r.id} person={r} people={people} onOpen={onOpen} depth={depth + 1} />)}</ul>}
    </li>
  );
};

/* -------------------------------------------------------------------- teams */

const TeamForm: React.FC<{ team: Team | null; onClose: () => void }> = ({ team, onClose }) => {
  const { view, act } = useWorkspace();
  const [draft, setDraft] = useState<Team | null>(team);
  useEffect(() => { if (team) setDraft(team); }, [team]);
  if (!draft) return null;
  const set = (change: Partial<Team>) => setDraft({ ...draft, ...change });
  const people = view.members.filter((m) => m.status === 'active');
  const save = () => {
    const ok = act(draft.id ? 'Changed a team' : 'Created a team', draft.name, (data) => {
      if (!draft.name.trim()) throw new ActionError('Give the team a name.');
      const id = draft.id || uid('t');
      const saved = { ...draft, id, name: draft.name.trim(), memberIds: Array.from(new Set([draft.leadId, ...draft.memberIds])) };
      if (draft.id) return { ...data, teams: patch(data.teams, id, saved) };
      return { ...data, teams: [...data.teams, saved], conversations: [...data.conversations, { id: uid('c'), kind: 'team', name: saved.name, teamId: id, memberIds: [] }] };
    }, draft.id ? 'Team saved' : 'Team created, with its own chat room');
    if (ok) onClose();
  };
  return (
    <Modal open={team !== null} onClose={onClose} title={draft.id ? `Edit ${team?.name ?? draft.name}` : 'New team'} footer={<><Button onClick={onClose}>Cancel</Button><Button tone="ink" onClick={save}>{draft.id ? 'Save changes' : 'Create team'}</Button></>}>
      <div className="ob-form">
        <Field label="Name" wide><Input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="What is it for?" wide><TextArea value={draft.purpose} onChange={(e) => set({ purpose: e.target.value })} /></Field>
        <Field label="Lead"><Select value={draft.leadId} onChange={(e) => set({ leadId: e.target.value })}>{people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Who can see it"><Select value={draft.privacy} onChange={(e) => set({ privacy: e.target.value as Team['privacy'] })}><option value="open">Open: anyone can look in</option><option value="private">Private: a locked tile</option><option value="hidden">Hidden: not listed</option></Select></Field>
        <Field label="Messages shared from outside" wide><Select value={draft.incomingShares} onChange={(e) => set({ incomingShares: e.target.value as Team['incomingShares'] })}><option value="allow">Arrive straight away</option><option value="approval">Wait for the lead to accept</option><option value="blocked">Not accepted</option></Select></Field>
        <fieldset className="ob-field is-wide">
          <legend className="ob-label">Members</legend>
          <div className="ob-chips">{people.map((m) => { const on = draft.memberIds.includes(m.id) || m.id === draft.leadId; return <button key={m.id} type="button" aria-pressed={on} className={`ob-chip ${on ? 'is-on' : ''}`} onClick={() => set({ memberIds: on ? draft.memberIds.filter((x) => x !== m.id) : [...draft.memberIds, m.id] })}>{m.name}</button>; })}</div>
        </fieldset>
      </div>
    </Modal>
  );
};

const Teams: React.FC = () => {
  const { view, me, can, personName } = useWorkspace();
  const { to } = useOrgPath();
  const [editing, setEditing] = useState<Team | null>(null);
  const [sharing, setSharing] = useState<Team | null>(null);
  const order = { member: 0, open: 1, locked: 2, hidden: 3 };
  const teams = [...view.teams].sort((a, b) => order[teamVisibility(a, me)] - order[teamVisibility(b, me)] || a.name.localeCompare(b.name));
  const room = (team: Team) => view.conversations.find((c) => c.teamId === team.id);
  return (
    <>
      {can('people.manage') && <div><Button icon={Plus} onClick={() => setEditing({ id: '', name: '', purpose: '', leadId: me.id, memberIds: [me.id], privacy: 'open', incomingShares: 'allow' })}>New team</Button></div>}
      <motion.div className="ob-tiles" variants={stagger}>
        {teams.map((team) => {
          const seen = teamVisibility(team, me);
          if (seen === 'locked') {
            return (
              <motion.article key={team.id} className="ob-tile is-locked" variants={rise}>
                <motion.span className="ob-lock" whileHover={{ rotate: [0, -8, 8, -4, 0] }} transition={{ duration: 0.45 }}><Lock size={18} aria-hidden /></motion.span>
                <h2>{team.name}</h2>
                <p>Private team</p>
                <Button size="sm" icon={Share2} onClick={() => setSharing(team)}>Send a message</Button>
              </motion.article>
            );
          }
          const chat = room(team);
          return (
            <motion.article key={team.id} className="ob-tile" variants={rise} whileHover={{ y: -4 }}>
              <header>{seen === 'member' ? <Badge tone="ink">Your team</Badge> : <Badge>Open</Badge>}{team.privacy !== 'open' && <Lock size={14} aria-label="Private" />}</header>
              <h2>{team.name}</h2>
              <p>{team.purpose}</p>
              <p className="ob-muted">Led by {personName(team.leadId)}</p>
              <footer>
                <AvatarStack names={team.memberIds.map(personName)} max={3} />
                <span className="ob-tile-actions">
                  {(team.leadId === me.id || can('people.manage')) && <Button size="sm" tone="quiet" icon={Pencil} aria-label={`Edit ${team.name}`} onClick={() => setEditing(team)} />}
                  {chat ? <LinkButton size="sm" icon={MessageCircle} to={to(`messages/${chat.id}`)}>Chat</LinkButton> : <Button size="sm" icon={Share2} onClick={() => setSharing(team)}>Message</Button>}
                </span>
              </footer>
            </motion.article>
          );
        })}
      </motion.div>
      <TeamForm team={editing} onClose={() => setEditing(null)} />
      <ShareDialog open={sharing !== null} onClose={() => setSharing(null)} teamId={sharing?.id} />
    </>
  );
};

/* --------------------------------------------------------------------- page */

const People: React.FC = () => {
  const { view, can } = useWorkspace();
  const { pathname } = useLocation();
  const go = useOrgNavigate();
  const [layout, setLayout] = useParam('view', 'directory');
  const [open, setOpen] = useParam('open');
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('all');
  const [inviting, setInviting] = useCreateFlag(can('people.manage'));
  const at = pathname.endsWith('/teams') ? 'teams' : layout;
  const active = view.members.filter((m) => m.status !== 'offboarded');
  const past = view.members.filter((m) => m.status === 'offboarded');
  const departments = Array.from(new Set(active.map((m) => m.department))).sort();
  const shown = active.filter((m) => (department === 'all' || m.department === department) && `${m.name} ${m.title} ${m.department} ${m.location}`.toLowerCase().includes(query.trim().toLowerCase()));
  const roots = active.filter((m) => !m.managerId || !active.some((x) => x.id === m.managerId));

  return (
    <Page title="People" lead={`${plural(active.length, 'person', 'people')} across ${plural(departments.length, 'department')}.`} aside={can('people.manage') && <Button tone="ink" icon={UserPlus} onClick={() => setInviting(true)}>Invite</Button>}>
      <div className="ob-toolbar">
        <Segmented label="View" value={at} onChange={(id) => (id === 'teams' ? go('people/teams') : at === 'teams' ? go(`people${id === 'directory' ? '' : `?view=${id}`}`) : setLayout(id))} options={[{ id: 'directory', label: 'Directory', icon: Users }, { id: 'chart', label: 'Org chart', icon: Network }, { id: 'teams', label: 'Teams', icon: Lock }]} />
        {at === 'directory' && (
          <>
            <SearchBox value={query} onChange={setQuery} placeholder="Find a person" />
            <Select aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)}><option value="all">Every department</option>{departments.map((d) => <option key={d}>{d}</option>)}</Select>
          </>
        )}
      </div>
      {at === 'teams' && <Teams />}
      {at === 'chart' && <div className="ob-org" tabIndex={0} aria-label="Organisation chart"><ul>{roots.map((r) => <Branch key={r.id} person={r} people={active} onOpen={setOpen} depth={0} />)}</ul></div>}
      {at === 'directory' && (
        shown.length === 0 ? <Empty icon={Users} title="Nobody matches">Try a name, a job title or a city.</Empty> : (
          <motion.div className="ob-people" variants={stagger}>
            {shown.map((m) => (
              <motion.button key={m.id} type="button" variants={rise} whileHover={{ y: -4 }} onClick={() => setOpen(m.id)}>
                <span className={`ob-presence is-${m.status === 'invited' ? 'invited' : m.availability.toLowerCase().replace(/ /g, '-')}`}><Avatar name={m.name} size="lg" title={false} /></span>
                <strong>{m.name}</strong>
                <span>{m.title}</span>
                <small>{m.status === 'invited' ? 'Invited' : m.availability}, {m.location}</small>
              </motion.button>
            ))}
          </motion.div>
        )
      )}
      {at === 'directory' && can('people.manage') && past.length > 0 && <Panel title="Left the company"><div className="ob-chips">{past.map((m) => <Pill key={m.id}>{m.name}</Pill>)}</div></Panel>}
      {at === 'chart' && can('people.manage') && <Notice>Open a person to change who they report to. Onboad stops any change that would make two people manage each other.</Notice>}
      <PersonDrawer id={open} onClose={() => setOpen('')} onOpen={setOpen} />
      <InviteForm open={inviting} onClose={() => setInviting(false)} />
    </Page>
  );
};

export default People;
