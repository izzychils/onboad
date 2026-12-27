import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { Message } from '../../types/workspace';
import { teamVisibility } from '../../lib/access';
import { shareTo } from '../../lib/actions';
import { dateTime } from '../../lib/format';
import { Button, Field, Notice, Select, TextArea } from '../ui/kit';
import { Modal } from '../ui/overlay';

/**
 * Sends a frozen copy of chosen messages to a person or team. People see exactly
 * what will be sent, and can cover any of it, before it goes.
 */
export const ShareDialog: React.FC<{ open: boolean; onClose: () => void; messages?: Message[]; fromRoomId?: string; fromName?: string; teamId?: string }> = ({ open, onClose, messages = [], fromRoomId, fromName, teamId }) => {
  const { view, me, act, personName } = useWorkspace();
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const [covered, setCovered] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!open) return;
    setTarget(teamId ? `team:${teamId}` : '');
    setNote('');
    setCovered(new Set());
  }, [open, teamId]);

  const [kind, id] = target.split(':');
  const team = kind === 'team' ? view.teams.find((t) => t.id === id) : undefined;
  const outside = team && teamVisibility(team, me) !== 'member';
  const blocked = outside && team.incomingShares === 'blocked';
  const held = outside && team.incomingShares === 'approval';

  const send = () => {
    const ok = act('Shared messages', team?.name ?? personName(id), shareTo(
      kind === 'team' ? { teamId: id } : { memberId: id },
      note,
      messages.length ? { from: fromName ?? 'a chat', items: messages.map((m) => ({ author: personName(m.authorId), at: m.at, body: covered.has(m.id) ? '' : m.body, attachments: covered.has(m.id) ? [] : m.attachments, redacted: covered.has(m.id) })) } : undefined,
      fromRoomId
    ), held ? `Sent to ${team?.name}. It appears once their lead accepts it` : 'Shared');
    if (ok) onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={messages.length ? `Share ${messages.length} message${messages.length > 1 ? 's' : ''}` : `Message ${team?.name ?? 'a team'}`}
      note={messages.length ? 'They get a copy of these messages only. They cannot open the original chat.' : undefined}
      footer={<><Button onClick={onClose}>Cancel</Button><Button tone="ink" disabled={!target || blocked || (!messages.length && !note.trim())} onClick={send}>{held ? 'Send for acceptance' : 'Send'}</Button></>}
    >
      {!teamId && (
        <Field label="Send to">
          <Select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Choose a person or team</option>
            <optgroup label="Teams">{view.teams.map((t) => <option key={t.id} value={`team:${t.id}`}>{t.name}{teamVisibility(t, me) === 'locked' ? ' (private)' : ''}</option>)}</optgroup>
            <optgroup label="People">{view.members.filter((m) => m.status === 'active' && m.id !== me.id).map((m) => <option key={m.id} value={`person:${m.id}`}>{m.name}</option>)}</optgroup>
          </Select>
        </Field>
      )}
      {blocked && <Notice tone="warn">{team.name} does not accept messages from outside the team. Ask a member directly instead.</Notice>}
      {held && <Notice>{team.name} is private. Its lead decides whether this message goes in.</Notice>}
      <Field label={messages.length ? 'Why are you sharing it?' : 'Message'}><TextArea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {messages.length > 0 && (
        <section className="ob-share-preview">
          <h3 className="ob-h3">What they will see</h3>
          <ul>
            {messages.map((m) => {
              const off = covered.has(m.id);
              return (
                <li key={m.id} className={off ? 'is-covered' : ''}>
                  <div>
                    <strong>{personName(m.authorId)}</strong> <small>{dateTime(m.at)}</small>
                    <p>{off ? 'Covered by the sender' : m.body || m.attachments.map((a) => a.name).join(', ')}</p>
                  </div>
                  <Button size="sm" tone="quiet" icon={off ? Eye : EyeOff} aria-label={off ? 'Show this message' : 'Cover this message'} onClick={() => setCovered((prev) => { const next = new Set(prev); if (off) next.delete(m.id); else next.add(m.id); return next; })} />
                </li>
              );
            })}
          </ul>
          <p className="ob-muted"><Lock size={12} aria-hidden /> A later edit in the original chat does not change this copy.</p>
        </section>
      )}
    </Modal>
  );
};
