import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckSquare, FileText, Film, Forward, Image as ImageIcon, Link2, MoreHorizontal, Pause, Pencil, Pin, Play, Reply, SmilePlus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { Attachment, Message } from '../../types/workspace';
import { ROLE_LABEL } from '../../lib/access';
import { clock, dateTime, fileSize, plural, seconds } from '../../lib/format';
import { useOrgPath } from '../../lib/hooks';
import { Popover } from '../shell/Popover';
import { Avatar, Badge, Button, TextArea, Tick } from '../ui/kit';
import { Sticker } from './Composer';

export const REACTIONS = ['👍', '❤️', '🎉', '😂', '👀', '✅'];

const VoiceNote: React.FC<{ note: Attachment }> = ({ note }) => {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const total = note.duration ?? 1;
  // Sample notes have no sound file, so only the ones recorded here can play.
  const bars = Array.from({ length: 28 }, (_, i) => 24 + Math.abs(Math.sin(i * 1.7 + total) * 60) + (i % 3) * 6);
  return (
    <span className="ob-voice">
      <button type="button" disabled={!note.url} aria-label={playing ? 'Pause voice note' : 'Play voice note'} title={note.url ? undefined : 'This sample note has no recording'} onClick={() => { if (playing) audio.current?.pause(); else void audio.current?.play(); }}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>
      <span className="ob-wave" aria-hidden>{bars.map((h, i) => <i key={i} className={i / bars.length <= at / total ? 'is-played' : ''} style={{ height: `${h}%` }} />)}</span>
      <small>{seconds(playing || at ? Math.round(at) : total)}</small>
      {note.url && <audio ref={audio} src={note.url} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} onEnded={() => { setPlaying(false); setAt(0); }} />}
    </span>
  );
};

export const AttachmentView: React.FC<{ item: Attachment }> = ({ item }) => {
  if (item.kind === 'sticker') return <motion.span initial={{ scale: 0.4, rotate: -14 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 15 }} style={{ display: 'inline-block' }}><Sticker name={item.name} /></motion.span>;
  if (item.kind === 'voice') return <VoiceNote note={item} />;
  if (item.kind === 'image' && item.url) return <img className="ob-photo" src={item.url} alt={item.name} />;
  const Icon = item.kind === 'image' ? ImageIcon : item.kind === 'video' ? Film : item.kind === 'link' ? Link2 : FileText;
  return <span className="ob-attachment"><Icon size={16} aria-hidden /><span>{item.name}{item.size && <small>{fileSize(item.size)}</small>}</span></span>;
};

/** Names after an @ stand out, and your own name more so. */
const Body: React.FC<{ text: string; find?: string }> = ({ text, find }) => {
  const { view, me } = useWorkspace();
  const names = view.members.map((m) => `@${m.name}`).sort((a, b) => b.length - a.length);
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(${[...names, ...(find ? [find] : [])].map(escape).join('|')})`, 'gi');
  return (
    <p>
      {text.split(pattern).map((part, i) => {
        if (i % 2 === 0) return part;
        if (part.startsWith('@')) return <span key={i} className={`ob-mention ${part === `@${me.name}` ? 'is-me' : ''}`}>{part}</span>;
        return <mark key={i}>{part}</mark>;
      })}
    </p>
  );
};

interface MessageItemProps {
  message: Message;
  /** True when the message above is by the same person, minutes earlier. */
  follows: boolean;
  replies?: number;
  highlight?: boolean;
  find?: string;
  selecting?: boolean;
  selected?: boolean;
  mayAccept?: boolean;
  onSelect?: () => void;
  onReply?: () => void;
  onReact: (emoji: string) => void;
  onEdit: (body: string) => void;
  onDelete: () => void;
  onPin: () => void;
  onShare: () => void;
  onTask: () => void;
  onDecide?: (accept: boolean) => void;
}

export const MessageItem: React.FC<MessageItemProps> = (props) => {
  const { message, follows, replies = 0, highlight, find, selecting, selected, mayAccept } = props;
  const { view, me } = useWorkspace();
  const { to } = useOrgPath();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body);
  const [older, setOlder] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const author = view.members.find((m) => m.id === message.authorId);
  const mine = message.authorId === me.id;
  useEffect(() => { if (highlight) ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [highlight]);

  if (message.deleted) return <article ref={ref} className="ob-message is-follow is-deleted"><span /><div><p>{mine ? 'You deleted this message' : `${author?.name ?? 'Someone'} deleted this message`}</p></div></article>;

  return (
    <motion.article ref={ref} layout="position" className={`ob-message ${follows ? 'is-follow' : ''} ${highlight ? 'is-found' : ''} ${selected ? 'is-selected' : ''}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24 }}>
      {selecting ? <Tick checked={Boolean(selected)} onChange={props.onSelect} label="Choose this message" /> : follows ? <time dateTime={message.at}>{clock(message.at)}</time> : <Avatar name={author?.name ?? '?'} />}
      <div>
        {(!follows || selecting) && <header><strong>{author?.name ?? 'Former member'}</strong>{author && <span className="ob-role" title={ROLE_LABEL[author.accessRole]}>{author.title}</span>}<time dateTime={message.at}>{clock(message.at)}</time></header>}
        {message.pinned && <span className="ob-pin"><Pin size={11} aria-hidden /> Pinned</span>}
        {message.pendingApproval && <div className="ob-actions"><Badge tone="warn">Waiting to be accepted</Badge>{mayAccept && <><Button size="sm" tone="ink" onClick={() => props.onDecide?.(true)}>Accept</Button><Button size="sm" onClick={() => props.onDecide?.(false)}>Decline</Button></>}</div>}
        {editing ? (
          <form className="ob-edit" onSubmit={(e) => { e.preventDefault(); if (draft.trim() && draft.trim() !== message.body) props.onEdit(draft.trim()); setEditing(false); }}>
            <TextArea autoFocus rows={2} aria-label="Edit message" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setEditing(false); }} />
            <span className="ob-actions"><Button size="sm" type="submit" tone="ink">Save</Button><Button size="sm" type="button" onClick={() => setEditing(false)}>Cancel</Button></span>
          </form>
        ) : message.body && <Body text={message.body} find={find} />}
        {message.editedAt && !editing && <button type="button" className="ob-edited" onClick={() => setOlder(!older)}>Edited {clock(message.editedAt)}</button>}
        {older && <ul className="ob-older">{message.previous?.map((text, i) => <li key={i}>{text}</li>)}</ul>}
        {message.forwarded && (
          <div className="ob-forward">
            <small><Forward size={12} aria-hidden /> Copied from {message.forwarded.from}</small>
            {message.forwarded.note && <p>{message.forwarded.note}</p>}
            <ul>{message.forwarded.items.map((item, i) => <li key={i}><strong>{item.author}</strong> <small>{dateTime(item.at)}</small>{item.redacted ? <em>Covered by the sender</em> : <p>{item.body}</p>}{item.attachments.map((a) => <AttachmentView key={a.id} item={a} />)}</li>)}</ul>
          </div>
        )}
        {message.attachments.length > 0 && <div className="ob-attachments">{message.attachments.map((a) => <AttachmentView key={a.id} item={a} />)}</div>}
        {Object.keys(message.reactions).length > 0 && (
          <div className="ob-reactions">
            {Object.entries(message.reactions).map(([emoji, by]) => <motion.button key={emoji} type="button" layout initial={{ scale: 0.5 }} animate={{ scale: 1 }} whileTap={{ scale: 0.85 }} className={by.includes(me.id) ? 'is-mine' : ''} aria-pressed={by.includes(me.id)} title={by.map((id) => view.members.find((m) => m.id === id)?.name).join(', ')} onClick={() => props.onReact(emoji)}>{emoji} {by.length}</motion.button>)}
          </div>
        )}
        {(replies > 0 || message.taskId) && <div className="ob-actions">{replies > 0 && <button type="button" className="ob-link" onClick={props.onReply}>{plural(replies, 'reply', 'replies')}</button>}{message.taskId && <Link className="ob-link" to={to(`work/tasks?open=${message.taskId}`)}><CheckSquare size={12} aria-hidden /> Now a task</Link>}</div>}
      </div>
      {!selecting && !editing && (
        <div className="ob-message-tools">
          <Popover label="React" side="top" width={236} button={({ open, toggle }) => <Button size="sm" tone="quiet" icon={SmilePlus} aria-label="React" aria-expanded={open} onClick={toggle} />}>
            {(close) => <div className="ob-emoji">{REACTIONS.map((e) => <motion.button key={e} type="button" whileHover={{ scale: 1.25, y: -3 }} aria-label={`React with ${e}`} onClick={() => { props.onReact(e); close(); }}>{e}</motion.button>)}</div>}
          </Popover>
          {props.onReply && <Button size="sm" tone="quiet" icon={Reply} aria-label="Reply" onClick={props.onReply} />}
          <Popover label="More actions" width={216} button={({ open, toggle }) => <Button size="sm" tone="quiet" icon={MoreHorizontal} aria-label="More actions" aria-expanded={open} onClick={toggle} />}>
            {(close) => (
              <>
                {[
                  { label: 'Share a copy', icon: Forward, run: props.onShare },
                  { label: 'Turn into a task', icon: CheckSquare, run: props.onTask, hide: Boolean(message.taskId) },
                  { label: message.pinned ? 'Unpin' : 'Pin', icon: Pin, run: props.onPin },
                  { label: 'Edit', icon: Pencil, run: () => { setDraft(message.body); setEditing(true); }, hide: !mine || !message.body },
                  { label: 'Delete', icon: Trash2, run: props.onDelete, hide: !mine },
                ].filter((x) => !x.hide).map(({ label, icon: Icon, run }) => <button key={label} type="button" className="ob-menu-item" onClick={() => { run(); close(); }}><Icon size={15} aria-hidden /><span>{label}</span></button>)}
              </>
            )}
          </Popover>
        </div>
      )}
    </motion.article>
  );
};
