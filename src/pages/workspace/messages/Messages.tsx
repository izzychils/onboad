import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Forward, Info, Lock, MessageCircle, Plus, Search, ShieldCheck, X } from 'lucide-react';
import { ActionError, useSample } from '../../../context/SampleContext';
import type { Attachment, AttachmentKind, Conversation, Message } from '../../../types/workspace';
import { roomMembers, teamVisibility } from '../../../lib/access';
import { decideShare, notify } from '../../../lib/actions';
import { clock, day, localDate, patch, plural, relativeDay, today, uid } from '../../../lib/format';
import { useCreateFlag, useOrgPath } from '../../../lib/hooks';
import { markRoomRead, readMarks, unreadRooms } from '../../../lib/unread';
import { AttachmentView, MessageItem } from '../../../components/messages/MessageItem';
import { Composer, draftFor } from '../../../components/messages/Composer';
import { ShareDialog } from '../../../components/messages/ShareDialog';
import { TaskForm } from '../../../components/work/TaskParts';
import { Avatar, AvatarStack, Button, Empty, Input, PersonChip, SearchBox, Segmented, Select } from '../../../components/ui/kit';
import { Modal } from '../../../components/ui/overlay';

type Filter = 'all' | 'link' | 'file' | 'image' | 'video' | 'voice' | 'mention' | 'pinned' | 'forwarded';
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Everything' }, { id: 'file', label: 'Files' }, { id: 'link', label: 'Links' }, { id: 'image', label: 'Photos' }, { id: 'video', label: 'Videos' },
  { id: 'voice', label: 'Voice notes' }, { id: 'mention', label: 'Mentions me' }, { id: 'pinned', label: 'Pinned' }, { id: 'forwarded', label: 'Shared copies' },
];
const TABS: Array<{ id: string; label: string; kinds: AttachmentKind[] }> = [
  { id: 'files', label: 'Files', kinds: ['file'] }, { id: 'media', label: 'Media', kinds: ['image', 'video'] }, { id: 'links', label: 'Links', kinds: ['link'] }, { id: 'audio', label: 'Audio', kinds: ['voice'] },
];

const Messages: React.FC = () => {
  const { roomId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { to } = useOrgPath();
  const { view, me, org, act, personName } = useSample();
  const unread = unreadRooms(view, me.id, org, readMarks());
  const [find, setFind] = useState('');
  const [starting, setStarting] = useCreateFlag();
  const [side, setSide] = useState<'none' | 'info' | 'search' | 'thread'>('none');
  const [threadOf, setThreadOf] = useState('');
  const [tab, setTab] = useState('files');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sender, setSender] = useState('');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [sharing, setSharing] = useState<Message[] | null>(null);
  const [tasking, setTasking] = useState<Message | null>(null);
  const [lockedTeam, setLockedTeam] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const target = params.get('m') ?? '';
  const withId = params.get('with');
  const withTeam = params.get('team');

  const other = (c: Conversation) => c.memberIds.find((id) => id !== me.id) ?? me.id;
  const title = (c: Conversation) => (c.kind === 'dm' ? personName(other(c)) : c.name);
  const lastOf = useMemo(() => {
    const map = new Map<string, Message>();
    view.messages.forEach((m) => { const now = map.get(m.conversationId); if (!now || m.at > now.at) map.set(m.conversationId, m); });
    return map;
  }, [view.messages]);
  const rooms = [...view.conversations].sort((a, b) => (lastOf.get(b.id)?.at ?? '').localeCompare(lastOf.get(a.id)?.at ?? ''));
  const shownRooms = rooms.filter((c) => title(c).toLowerCase().includes(find.trim().toLowerCase()));
  const lockedTeams = view.teams.filter((t) => teamVisibility(t, me) === 'locked' && t.name.toLowerCase().includes(find.trim().toLowerCase()));
  const room = view.conversations.find((c) => c.id === roomId);

  const openRoom = (id: string) => navigate(to(`messages/${id}`));
  const startWith = (memberId: string) => {
    const found = view.conversations.find((c) => c.kind === 'dm' && c.memberIds.includes(memberId) && c.memberIds.includes(me.id));
    if (found) return openRoom(found.id);
    const id = uid('d');
    if (act('Started a direct message', personName(memberId), (data) => ({ ...data, conversations: [...data.conversations, { id, kind: 'dm', name: '', memberIds: [me.id, memberId] }] }))) openRoom(id);
  };
  // `?with=` comes from a profile or an onboarding page.
  const asked = useRef('');
  useEffect(() => {
    if (!withId || asked.current === withId || withId === me.id) return;
    asked.current = withId;
    startWith(withId);
    // Runs once for each link followed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withId]);

  // `?team=` comes from the teams page, which does not know the rooms.
  useEffect(() => {
    const found = withTeam && view.conversations.find((c) => c.teamId === withTeam);
    if (found) openRoom(found.id);
    // Runs once for each link followed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withTeam]);

  const all = useMemo(() => view.messages.filter((m) => m.conversationId === roomId).sort((a, b) => a.at.localeCompare(b.at)), [view.messages, roomId]);
  const top = all.filter((m) => !m.parentId);
  const newest = all[all.length - 1]?.at;
  useEffect(() => { if (room && newest) markRoomRead(`${org}:${me.id}:${room.id}`, newest); }, [room, newest, org, me.id]);
  useEffect(() => { if (!target) end.current?.scrollIntoView({ block: 'end' }); }, [roomId, top.length, target]);
  useEffect(() => { setSide('none'); setSelecting(false); setChosen([]); setQuery(''); setFilter('all'); setSender(''); }, [roomId]);
  useEffect(() => {
    const parent = all.find((m) => m.id === target)?.parentId;
    if (parent) { setThreadOf(parent); setSide('thread'); }
    // Only when the link changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const people = room ? view.members.filter((m) => roomMembers(room, view.teams).includes(m.id)) : [];
  const team = view.teams.find((t) => t.id === room?.teamId);
  const change = (message: Message, label: string, next: Partial<Message>, toast?: string) => act(label, `A message in ${room ? title(room) : 'a chat'}`, (data) => ({ ...data, messages: patch(data.messages, message.id, next) }), toast);
  const send = (parentId?: string) => (body: string, attachments: Attachment[]) =>
    act('Sent a message', room ? title(room) : '', (data, context) => {
      if (!room) throw new ActionError('Choose a chat first.');
      const id = uid('m');
      const message: Message = { id, conversationId: room.id, authorId: me.id, at: context.now, body, parentId, attachments, reactions: {} };
      const mentioned = people.filter((p) => p.id !== me.id && body.includes(`@${p.name}`));
      return mentioned.reduce((next, p) => notify(next, context, p.id, `${me.name} mentioned you`, body, `messages/${room.id}?m=${id}`), { ...data, messages: [...data.messages, message] });
    });
  const itemProps = (m: Message) => ({
    onReact: (emoji: string) => { const by = m.reactions[emoji] ?? []; const reactions = { ...m.reactions, [emoji]: by.includes(me.id) ? by.filter((x) => x !== me.id) : [...by, me.id] }; if (!reactions[emoji].length) delete reactions[emoji]; change(m, 'Reacted to a message', { reactions }); },
    onEdit: (body: string) => { change(m, 'Edited a message', { body, editedAt: new Date().toISOString(), previous: [...(m.previous ?? []), m.body] }); },
    onDelete: () => { change(m, 'Deleted a message', { deleted: true, body: '', attachments: [], previous: undefined, forwarded: undefined, reactions: {}, pinned: false }, 'Message deleted'); },
    onPin: () => { change(m, m.pinned ? 'Unpinned a message' : 'Pinned a message', { pinned: !m.pinned }, m.pinned ? 'Unpinned' : 'Pinned for everyone here'); },
    onShare: () => share([m]),
    onTask: () => setTasking(m),
    mayAccept: Boolean(m.pendingApproval && team && (team.leadId === me.id || me.accessRole === 'owner')),
    onDecide: (accept: boolean) => { act(accept ? 'Accepted shared messages' : 'Declined shared messages', team?.name ?? '', decideShare(m.id, accept), accept ? 'Accepted' : 'Declined'); },
  });
  const share = (messages: Message[]) => {
    if (room?.protected) {
      act('Tried to share from a protected room', title(room), () => { throw new ActionError('Messages in this room cannot be shared, because it holds pay or finance details.'); });
      return;
    }
    setSharing(messages);
  };

  const words = query.trim().toLowerCase();
  const results = all.filter((m) => {
    if (m.deleted) return false;
    if (sender && m.authorId !== sender) return false;
    const date = localDate(m.at);
    if ((from && date < from) || (until && date > until)) return false;
    if (filter === 'mention' && !m.body.includes(`@${me.name}`)) return false;
    if (filter === 'pinned' && !m.pinned) return false;
    if (filter === 'forwarded' && !m.forwarded) return false;
    if (['link', 'file', 'image', 'video', 'voice'].includes(filter) && !m.attachments.some((a) => a.kind === filter)) return false;
    return `${m.body} ${m.attachments.map((a) => `${a.name} ${a.text ?? ''}`).join(' ')} ${m.forwarded?.items.map((i) => (i.redacted ? '' : i.body)).join(' ') ?? ''}`.toLowerCase().includes(words);
  }).reverse();
  const searching = Boolean(words) || filter !== 'all' || Boolean(sender) || Boolean(from) || Boolean(until);
  const jump = (id: string) => setParams({ m: id }, { replace: true });
  const parent = all.find((m) => m.id === threadOf);
  const media = all.filter((m) => !m.deleted).flatMap((m) => m.attachments.map((a) => ({ a, m }))).filter(({ a }) => TABS.find((t) => t.id === tab)?.kinds.includes(a.kind)).reverse();
  const pinned = all.filter((m) => m.pinned && !m.deleted);

  const roomRow = (c: Conversation) => {
    const last = lastOf.get(c.id);
    const count = c.id === roomId ? 0 : unread.get(c.id) ?? 0;
    const draft = c.id !== roomId && draftFor(`${org}:${me.id}:${c.id}`);
    return (
      <li key={c.id}>
        <button type="button" className={`ob-room ${c.id === roomId ? 'is-on' : ''} ${count ? 'is-new' : ''}`} aria-current={c.id === roomId || undefined} onClick={() => openRoom(c.id)}>
          {c.id === roomId && <motion.span layoutId="ob-room-on" className="ob-room-on" transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
          <Avatar name={title(c)} title={false} />
          <span><strong>{title(c)}{c.protected && <ShieldCheck size={12} aria-label="Protected room" />}</strong><small>{draft ? <em>Draft: {draft}</em> : last ? `${last.authorId === me.id ? 'You: ' : ''}${last.deleted ? 'Message deleted' : last.body || last.attachments[0]?.name || 'Shared messages'}` : 'No messages yet'}</small></span>
          <span className="ob-room-end">{last && <time>{localDate(last.at) === today() ? clock(last.at) : day(last.at).replace(/ \d{4}$/, '')}</time>}{count > 0 && <b aria-label={`${count} unread`}>{count}</b>}</span>
        </button>
      </li>
    );
  };

  return (
    <div className={`ob-chat ${room ? 'has-room' : ''} ${side !== 'none' ? 'has-side' : ''}`}>
      <h1 className="ob-sr">Messages</h1>
      <aside className="ob-rooms" aria-label="Chats">
        <header><h2>Messages</h2><Button size="sm" icon={Plus} aria-label="New message" onClick={() => setStarting(true)} /></header>
        <SearchBox value={find} onChange={setFind} placeholder="Find a chat" />
        <nav>
          <h3>Teams</h3>
          <ul>{shownRooms.filter((c) => c.kind === 'team').map(roomRow)}</ul>
          {lockedTeams.length > 0 && <ul>{lockedTeams.map((t) => <li key={t.id}><button type="button" className="ob-room is-locked" onClick={() => setLockedTeam(t.id)}><span className="ob-lock"><Lock size={14} aria-hidden /></span><span><strong>{t.name}</strong><small>Private. Send them a message</small></span></button></li>)}</ul>}
          <h3>Direct messages</h3>
          <ul>{shownRooms.filter((c) => c.kind === 'dm').map(roomRow)}</ul>
        </nav>
      </aside>

      <section className="ob-room-main" aria-label={room ? title(room) : 'Chat'}>
        {!room ? (
          <Empty icon={MessageCircle} title={roomId ? 'You are not in this chat' : 'Choose a chat'} action={<Button icon={Plus} onClick={() => setStarting(true)}>New message</Button>}>{roomId ? 'Ask a member to add you, or send the team a message instead.' : 'Your teams and direct messages are on the left.'}</Empty>
        ) : (
          <>
            <header className="ob-room-head">
              <Button size="sm" tone="quiet" icon={ArrowLeft} aria-label="All chats" className="ob-only-small" onClick={() => navigate(to('messages'))} />
              <Avatar name={title(room)} title={false} />
              <div><h2>{title(room)}</h2><small>{room.kind === 'dm' ? people.find((p) => p.id !== me.id)?.title : plural(people.length, 'member')}{room.protected && ', nothing can be shared out of here'}</small></div>
              <span className="ob-hide-small">{room.kind === 'team' && <AvatarStack names={people.map((p) => p.name)} max={4} />}</span>
              <Button size="sm" tone="quiet" icon={Forward} aria-label="Choose messages to share" aria-pressed={selecting} onClick={() => { setSelecting(!selecting); setChosen([]); }} />
              <Button size="sm" tone="quiet" icon={Search} aria-label="Search this chat" aria-pressed={side === 'search'} onClick={() => setSide(side === 'search' ? 'none' : 'search')} />
              <Button size="sm" tone="quiet" icon={Info} aria-label="Files and members" aria-pressed={side === 'info'} onClick={() => setSide(side === 'info' ? 'none' : 'info')} />
            </header>
            <div className="ob-thread" role="log" aria-label="Messages" tabIndex={0}>
              {top.length === 0 && <Empty icon={MessageCircle} title={`Say hello to ${title(room)}`}>Messages, files and voice notes will show up here.</Empty>}
              {top.map((m, i) => {
                const before = top[i - 1];
                const newDay = !before || localDate(before.at) !== localDate(m.at);
                const follows = !newDay && before.authorId === m.authorId && !before.deleted && new Date(m.at).getTime() - new Date(before.at).getTime() < 5 * 60000 && !m.pinned;
                return (
                  <React.Fragment key={m.id}>
                    {newDay && <div className="ob-day"><span>{localDate(m.at) === today() ? 'Today' : relativeDay(m.at) === 'Yesterday' ? 'Yesterday' : day(m.at)}</span></div>}
                    <MessageItem message={m} follows={follows} replies={all.filter((r) => r.parentId === m.id).length} highlight={m.id === target} find={words || undefined} selecting={selecting} selected={chosen.includes(m.id)} onSelect={() => setChosen((prev) => (prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id]))} onReply={() => { setThreadOf(m.id); setSide('thread'); }} {...itemProps(m)} />
                  </React.Fragment>
                );
              })}
              <div ref={end} />
            </div>
            <AnimatePresence mode="popLayout" initial={false}>
              {selecting ? (
                <motion.div key="select" className="ob-select-bar" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }}>
                  <span>{chosen.length ? `${plural(chosen.length, 'message')} chosen` : 'Tick the messages to share'}</span>
                  <Button size="sm" onClick={() => { setSelecting(false); setChosen([]); }}>Cancel</Button>
                  <Button size="sm" tone="ink" icon={Forward} disabled={!chosen.length} onClick={() => share(all.filter((m) => chosen.includes(m.id) && !m.deleted))}>Share</Button>
                </motion.div>
              ) : <motion.div key="write" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Composer draftKey={`${org}:${me.id}:${room.id}`} people={people} placeholder={`Write to ${title(room)}`} onSend={send()} /></motion.div>}
            </AnimatePresence>
          </>
        )}
      </section>

      <AnimatePresence>
        {room && side !== 'none' && (
          <motion.aside key={side} className="ob-room-side" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }} transition={{ duration: 0.22 }} aria-label={side === 'thread' ? 'Replies' : side === 'search' ? 'Search this chat' : 'About this chat'}>
            <header><h2>{side === 'thread' ? 'Replies' : side === 'search' ? 'Search this chat' : 'About this chat'}</h2><Button size="sm" tone="quiet" icon={X} aria-label="Close" onClick={() => setSide('none')} /></header>
            {side === 'thread' && parent && (
              <>
                <div className="ob-thread is-side">
                  <MessageItem message={parent} follows={false} {...itemProps(parent)} />
                  {all.filter((m) => m.parentId === parent.id).map((m) => <MessageItem key={m.id} message={m} follows={false} highlight={m.id === target} {...itemProps(m)} />)}
                </div>
                <Composer small draftKey={`${org}:${me.id}:${room.id}:${parent.id}`} people={people} placeholder="Reply" onSend={send(parent.id)} />
              </>
            )}
            {side === 'search' && (
              <>
                <SearchBox value={query} onChange={setQuery} placeholder="Words or file names" />
                <div className="ob-chips">{FILTERS.map((f) => <button key={f.id} type="button" className={`ob-chip ${filter === f.id ? 'is-on' : ''}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}</div>
                <Select aria-label="Sent by" value={sender} onChange={(e) => setSender(e.target.value)}><option value="">Sent by anyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
                <div className="ob-dates"><label>From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label>To<Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></label></div>
                {searching ? (
                  <>
                    <p className="ob-muted" role="status">{plural(results.length, 'message')} found</p>
                    <ul className="ob-results">{results.map((m) => <li key={m.id}><button type="button" className={m.id === target ? 'is-on' : ''} onClick={() => jump(m.id)}><strong>{personName(m.authorId)}</strong><small>{day(m.at)}, {clock(m.at)}</small><span>{m.body || m.attachments[0]?.name || `Copied from ${m.forwarded?.from}`}</span></button></li>)}</ul>
                  </>
                ) : <p className="ob-muted">Type a word, or pick a filter. Choose a result to jump to it.</p>}
              </>
            )}
            {side === 'info' && (
              <>
                {pinned.length > 0 && <section><h3>Pinned</h3><ul className="ob-results">{pinned.map((m) => <li key={m.id}><button type="button" onClick={() => jump(m.id)}><strong>{personName(m.authorId)}</strong><span>{m.body || m.attachments[0]?.name}</span></button></li>)}</ul></section>}
                <section>
                  <Segmented label="Attachments" value={tab} onChange={setTab} options={TABS.map((t) => ({ id: t.id, label: t.label }))} />
                  {media.length === 0 ? <p className="ob-muted">Nothing here yet.</p> : <ul className="ob-media">{media.map(({ a, m }) => <li key={a.id}><AttachmentView item={a} /><button type="button" className="ob-link" onClick={() => jump(m.id)}>{personName(m.authorId)}, {day(m.at)}</button></li>)}</ul>}
                </section>
                <section><h3>{plural(people.length, 'member')}</h3><ul className="ob-members">{people.map((p) => <li key={p.id}><PersonChip id={p.id} /><small>{p.title}</small></li>)}</ul></section>
              </>
            )}
          </motion.aside>
        )}
      </AnimatePresence>

      <Modal open={starting} onClose={() => setStarting(false)} title="New message" note="Choose who you want to talk to.">
        <ul className="ob-pick-people">{view.members.filter((m) => m.status === 'active' && m.id !== me.id).map((m) => <li key={m.id}><button type="button" className="ob-menu-item" onClick={() => startWith(m.id)}><Avatar name={m.name} size="sm" title={false} /><span>{m.name}<small>{m.title}</small></span></button></li>)}</ul>
      </Modal>
      <ShareDialog open={sharing !== null} onClose={() => { setSharing(null); setSelecting(false); setChosen([]); }} messages={sharing ?? []} fromRoomId={room?.id} fromName={room?.kind === 'dm' ? 'a direct message' : room?.name} />
      <ShareDialog open={Boolean(lockedTeam)} onClose={() => setLockedTeam('')} teamId={lockedTeam} />
      <TaskForm
        open={tasking !== null}
        onClose={() => setTasking(null)}
        preset={tasking ? { title: tasking.body.split(/[.!?\n]/)[0].slice(0, 80), description: tasking.body, source: `a message from ${personName(tasking.authorId)}`, assigneeId: me.id } : undefined}
        onSaved={(task) => tasking && change(tasking, 'Turned a message into a task', { taskId: task.id })}
      />
    </div>
  );
};

export default Messages;
