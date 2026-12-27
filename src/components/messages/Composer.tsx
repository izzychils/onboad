import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AtSign, Mic, Paperclip, Send, Smile, Square, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { Attachment, Member } from '../../types/workspace';
import { fileSize, seconds, uid } from '../../lib/format';
import { Popover } from '../shell/Popover';
import { Avatar, Button } from '../ui/kit';
import { Modal } from '../ui/overlay';

export const STICKERS = ['Shipped', 'Nice work', 'On it', 'Thank you', 'Big yes', 'Lunch?', 'Well done', 'Coffee first'];
export const Sticker: React.FC<{ name: string }> = ({ name }) => <span className="ob-sticker" data-tone={STICKERS.indexOf(name) % 4}>{name}</span>;

const DRAFTS = 'onboad.drafts.v1';
const readDrafts = (): Record<string, string> => {
  try { return JSON.parse(window.localStorage.getItem(DRAFTS) ?? '{}') as Record<string, string>; } catch { return {}; }
};
export const draftFor = (key: string) => readDrafts()[key] ?? '';
const saveDraft = (key: string, text: string) => {
  const all = readDrafts();
  if (text) all[key] = text; else delete all[key];
  try { window.localStorage.setItem(DRAFTS, JSON.stringify(all)); } catch { /* A full disk only loses the draft. */ }
};

/** Shrinks a picture so a preview can be kept in the browser. */
const shrink = (file: File): Promise<string | undefined> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 480 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    image.onerror = () => { URL.revokeObjectURL(url); resolve(undefined); };
    image.src = url;
  });

const MAX_FILE = 25 * 1024 * 1024;
const MAX_VOICE = 60;

interface ComposerProps {
  draftKey: string;
  people: Member[];
  placeholder: string;
  onSend: (body: string, attachments: Attachment[]) => boolean;
  small?: boolean;
}

export const Composer: React.FC<ComposerProps> = ({ draftKey, people, placeholder, onSend, small }) => {
  const { me } = useWorkspace();
  const toast = useToast();
  const [text, setText] = useState(() => draftFor(draftKey));
  const [files, setFiles] = useState<Attachment[]>([]);
  const [mention, setMention] = useState<{ word: string; at: number } | null>(null);
  const [option, setOption] = useState(0);
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState<{ stop: (keep: boolean) => void } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => { setText(draftFor(draftKey)); setFiles([]); setMention(null); }, [draftKey]);
  useEffect(() => {
    const area = box.current;
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${Math.min(160, area.scrollHeight)}px`;
  }, [text]);
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setElapsed((n) => { if (n + 1 >= MAX_VOICE) recording.stop(true); return n + 1; }), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);
  // Leaving the room must never leave a microphone on.
  const live = useRef(recording);
  live.current = recording;
  useEffect(() => () => live.current?.stop(false), [draftKey]);

  const change = (value: string, caret: number) => {
    setText(value);
    saveDraft(draftKey, value);
    const found = /(^|\s)@([\p{L}]*)$/u.exec(value.slice(0, caret));
    setMention(found ? { word: found[2].toLowerCase(), at: caret - found[2].length - 1 } : null);
    setOption(0);
  };
  const options = mention ? people.filter((p) => p.id !== me.id && p.name.toLowerCase().includes(mention.word)).slice(0, 5) : [];
  const pick = (person: Member) => {
    if (!mention) return;
    const next = `${text.slice(0, mention.at)}@${person.name} ${text.slice(mention.at + mention.word.length + 1)}`;
    setText(next);
    saveDraft(draftKey, next);
    setMention(null);
    box.current?.focus();
  };

  const send = (extra: Attachment[] = []) => {
    const body = extra.length ? '' : text.trim();
    const links = Array.from(body.matchAll(/\bhttps?:\/\/[^\s]+/g), (m): Attachment => ({ id: uid('at'), kind: 'link', name: m[0].replace(/^https?:\/\//, '').replace(/[.,)]+$/, '') }));
    const all = extra.length ? extra : [...files, ...links];
    if (!body && !all.length) return;
    if (!onSend(body, all)) return;
    if (extra.length) return;
    setText('');
    saveDraft(draftKey, '');
    setFiles([]);
  };

  const addFiles = async (list: FileList | null) => {
    for (const file of Array.from(list ?? [])) {
      if (file.size > MAX_FILE) { toast(`${file.name} is larger than 25 MB.`, 'problem'); continue; }
      if (/\.(exe|bat|cmd|msi|js|vbs|scr)$/i.test(file.name)) { toast('Programs cannot be shared here.', 'problem'); continue; }
      const kind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'voice' : 'file';
      const url = kind === 'image' ? await shrink(file) : undefined;
      setFiles((prev) => [...prev, { id: uid('at'), kind, name: file.name, size: file.size, url }]);
    }
  };

  const record = async () => {
    setConsent(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      const parts: Blob[] = [];
      const began = Date.now();
      let keep = true;
      recorder.ondataavailable = (event) => parts.push(event.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (!keep) return;
        const reader = new FileReader();
        reader.onload = () => send([{ id: uid('at'), kind: 'voice', name: 'Voice note', duration: Math.max(1, Math.round((Date.now() - began) / 1000)), url: String(reader.result) }]);
        reader.readAsDataURL(new Blob(parts, { type: recorder.mimeType }));
      };
      recorder.start();
      setElapsed(0);
      setRecording({ stop: (want) => { if (recorder.state === 'inactive') return; keep = want; recorder.stop(); setRecording(null); } });
    } catch {
      toast('The microphone is not available. Check the permission in your browser.', 'problem');
    }
  };

  return (
    <div className={`ob-composer ${small ? 'is-small' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void addFiles(e.dataTransfer.files); }}>
      <AnimatePresence>
        {options.length > 0 && (
          <motion.ul className="ob-mentions" role="listbox" aria-label="People to mention" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
            {options.map((p, i) => <li key={p.id} role="option" aria-selected={i === option}><button type="button" className="ob-menu-item" data-highlighted={i === option || undefined} onMouseDown={(e) => { e.preventDefault(); pick(p); }}><Avatar name={p.name} size="sm" title={false} /><span>{p.name}<small>{p.title}</small></span></button></li>)}
          </motion.ul>
        )}
      </AnimatePresence>
      {files.length > 0 && <ul className="ob-attach-row">{files.map((f) => <li key={f.id}>{f.url && <img src={f.url} alt="" />}<span>{f.name}<small>{fileSize(f.size)}</small></span><button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x.id !== f.id))}><X size={13} /></button></li>)}</ul>}
      {recording ? (
        <div className="ob-recording" role="status">
          <motion.i animate={{ scale: [1, 1.5, 1], opacity: [1, 0.4, 1] }} transition={{ repeat: Infinity, duration: 1.2 }} />
          <span>Recording {seconds(elapsed)} of {seconds(MAX_VOICE)}</span>
          <Button size="sm" tone="quiet" onClick={() => recording.stop(false)}>Discard</Button>
          <Button size="sm" tone="ink" icon={Square} onClick={() => recording.stop(true)}>Stop and send</Button>
        </div>
      ) : (
        <div className="ob-compose-row">
          <textarea
            ref={box}
            rows={1}
            value={text}
            aria-label={placeholder}
            placeholder={placeholder}
            onChange={(e) => change(e.target.value, e.target.selectionStart)}
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void addFiles(e.clipboardData.files); } }}
            onKeyDown={(e) => {
              if (options.length) {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOption((n) => (n + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length); return; }
                if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(options[option]); return; }
                if (e.key === 'Escape') { setMention(null); return; }
              }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
            }}
          />
          <div className="ob-compose-tools">
            <Button size="sm" tone="quiet" icon={AtSign} aria-label="Mention someone" onClick={() => { const next = `${text}${text && !text.endsWith(' ') ? ' ' : ''}@`; change(next, next.length); box.current?.focus(); }} />
            <Button size="sm" tone="quiet" icon={Paperclip} aria-label="Attach files" onClick={() => picker.current?.click()} />
            <Popover label="Stickers" side="top" width={264} button={({ open, toggle }) => <Button size="sm" tone="quiet" icon={Smile} aria-label="Stickers" aria-expanded={open} onClick={toggle} />}>
              {(close) => <div className="ob-sticker-grid">{STICKERS.map((name) => <button key={name} type="button" onClick={() => { send([{ id: uid('at'), kind: 'sticker', name }]); close(); }}><Sticker name={name} /></button>)}</div>}
            </Popover>
            <Button size="sm" tone="quiet" icon={Mic} aria-label="Record a voice note" onClick={() => setConsent(true)} />
            <Button size="sm" tone="ink" icon={Send} aria-label="Send" disabled={!text.trim() && !files.length} onClick={() => send()} />
          </div>
        </div>
      )}
      <input ref={picker} type="file" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
      <Modal open={consent} onClose={() => setConsent(false)} title="Record a voice note?" note="Your browser will ask to use the microphone. It is on only while you record, and everyone in this chat will be able to play the note." footer={<><Button onClick={() => setConsent(false)}>Not now</Button><Button tone="ink" icon={Mic} onClick={() => void record()}>Start recording</Button></>}>
        <p className="ob-muted">Notes can be up to one minute long. In this sample workspace they are kept in your browser only.</p>
      </Modal>
    </div>
  );
};
