import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, Clapperboard, FileText, Link2, MessageCircle, ScrollText, Trash2, Upload } from 'lucide-react';
import { ActionError, useWorkspace } from '../../context/WorkspaceContext';
import type { Resource } from '../../types/workspace';
import { day, plural, today, uid } from '../../lib/format';
import { useCreateFlag, useOrgPath } from '../../lib/hooks';
import { Button, Empty, Facts, Field, Input, LinkButton, Page, Pill, SearchBox, Segmented, Select, TextArea, stagger, useParam } from '../../components/ui/kit';
import { Drawer, Modal } from '../../components/ui/overlay';

const ICON: Record<Resource['type'], React.ElementType> = { PDF: ScrollText, Video: Clapperboard, Link: Link2, Document: FileText };
const ACTION: Record<Resource['type'], string> = { PDF: 'Read', Video: 'Watch', Link: 'Open', Document: 'Read' };

/** A drawn cover instead of a stock picture. The lines match the file type. */
const Cover: React.FC<{ type: Resource['type']; index: number }> = ({ type, index }) => {
  const Icon = ICON[type];
  return (
    <span className={`ob-cover is-${type.toLowerCase()}`} aria-hidden>
      <span className="ob-cover-sheet">
        {type === 'Video' ? <i className="is-play" /> : [82, 94, 70, 88, 46].map((w, i) => <motion.i key={i} initial={{ width: 0 }} animate={{ width: `${w}%` }} transition={{ delay: 0.15 + index * 0.04 + i * 0.05, duration: 0.5 }} />)}
      </span>
      <em><Icon size={16} /></em>
    </span>
  );
};

const Resources: React.FC = () => {
  const { view, can, act, me, personName } = useWorkspace();
  const { to } = useOrgPath();
  const [category, setCategory] = useParam('category', 'All');
  const [open, setOpen] = useParam('open');
  const [query, setQuery] = useState('');
  const mayAdd = can('documents.manage') || can('people.manage');
  const [adding, setAdding] = useCreateFlag(mayAdd);
  const [draft, setDraft] = useState({ title: '', description: '', type: 'PDF' as Resource['type'], category: 'Policy' });
  const [file, setFile] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  const categories = Array.from(new Set(view.resources.map((r) => r.category))).sort();
  const shown = view.resources
    .filter((r) => category === 'All' || r.category === category)
    .filter((r) => `${r.title} ${r.description} ${r.category}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  const item = view.resources.find((r) => r.id === open);
  const [last, setLast] = useState(item);
  if (item && item !== last) setLast(item);

  const pick = (list: FileList | null) => {
    const chosen = list?.[0];
    if (!chosen) return;
    const ext = chosen.name.split('.').pop()?.toLowerCase() ?? '';
    setFile(chosen.name);
    setDraft((prev) => ({ ...prev, title: prev.title || chosen.name.replace(/\.[^.]+$/, ''), type: ext === 'pdf' ? 'PDF' : ['mp4', 'mov', 'webm'].includes(ext) ? 'Video' : 'Document' }));
  };

  const save = () => {
    const ok = act('Added a resource', draft.title, (data) => {
      if (!draft.title.trim()) throw new ActionError('Give it a title people will recognise.');
      if (!draft.description.trim()) throw new ActionError('Add one line on what it helps with.');
      return { ...data, resources: [{ ...draft, id: uid('r'), title: draft.title.trim(), description: draft.description.trim(), uploadedAt: today(), uploadedBy: me.id }, ...data.resources] };
    }, 'Added to the library');
    if (!ok) return;
    setAdding(false);
    setDraft({ title: '', description: '', type: 'PDF', category: draft.category });
    setFile('');
  };

  return (
    <Page title="Resource library" lead={`${plural(view.resources.length, 'guide')} to help people settle in and do good work.`} aside={mayAdd && <Button tone="ink" icon={Upload} onClick={() => setAdding(true)}>Add a resource</Button>}>
      <div className="ob-toolbar">
        <Segmented label="Category" value={category} onChange={setCategory} options={[{ id: 'All', label: 'All', count: view.resources.length }, ...categories.map((c) => ({ id: c, label: c, count: view.resources.filter((r) => r.category === c).length }))]} />
        <SearchBox value={query} onChange={setQuery} placeholder="Search the library" />
      </div>
      {shown.length === 0 ? (
        <Empty icon={BookOpen} title={view.resources.length ? 'Nothing matches' : 'The library is empty'} action={view.resources.length ? <Button onClick={() => { setQuery(''); setCategory('All'); }}>Clear filters</Button> : undefined}>
          {view.resources.length ? 'Try another word or category.' : 'Handbooks, policies and training will live here.'}
        </Empty>
      ) : (
        <motion.ul className="ob-library" variants={stagger}>
          <AnimatePresence mode="popLayout">
            {shown.map((r, i) => (
              <motion.li key={r.id} layout initial={{ opacity: 0, y: 18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1, transition: { delay: i * 0.04 } }} exit={{ opacity: 0, scale: 0.95 }} transition={{ type: 'spring', stiffness: 360, damping: 32 }}>
                <button type="button" onClick={() => setOpen(r.id)}>
                  <Cover type={r.type} index={i} />
                  <strong>{r.title}</strong>
                  <span>{r.description}</span>
                  <small><Pill>{r.category}</Pill>{day(r.uploadedAt)}</small>
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      )}

      {last && (
        <Drawer
          open={Boolean(item)}
          onClose={() => setOpen('')}
          title={last.title}
          note={last.description}
          footer={
            <>
              {mayAdd && <Button icon={Trash2} onClick={() => { act('Removed a resource', last.title, (data) => ({ ...data, resources: data.resources.filter((r) => r.id !== last.id) }), 'Removed from the library'); setOpen(''); }}>Remove</Button>}
              {last.uploadedBy !== me.id && <LinkButton to={to(`messages?with=${last.uploadedBy}`)} icon={MessageCircle}>Ask {personName(last.uploadedBy).split(' ')[0]} about it</LinkButton>}
            </>
          }
        >
          <div className="ob-cover-large"><Cover type={last.type} index={0} /></div>
          <Facts items={[['Type', last.type], ['Category', last.category], ['Added', day(last.uploadedAt)], ['Added by', personName(last.uploadedBy)]]} />
          <p className="ob-muted">{ACTION[last.type]}ing files needs storage, which this sample workspace does not have. It keeps the details of a file, not the file itself.</p>
        </Drawer>
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title="Add a resource" footer={<><Button onClick={() => setAdding(false)}>Cancel</Button><Button tone="ink" onClick={save}>Add to library</Button></>}>
        <button type="button" className="ob-drop" onClick={() => picker.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files); }}>
          <Upload size={20} aria-hidden />
          <strong>{file || 'Choose a file or drop it here'}</strong>
          <span>PDF, video or document</span>
        </button>
        <input ref={picker} type="file" hidden accept=".pdf,.doc,.docx,.pptx,.xlsx,.mp4,.mov,.webm" onChange={(e) => pick(e.target.files)} />
        <div className="ob-form">
          <Field label="Title" wide><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
          <Field label="What does it help with?" wide><TextArea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
          <Field label="Type"><Select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as Resource['type'] })}>{Object.keys(ICON).map((t) => <option key={t}>{t}</option>)}</Select></Field>
          <Field label="Category"><Select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>{Array.from(new Set([...categories, 'Policy', 'Training', 'IT', 'Culture', 'Benefits'])).map((c) => <option key={c}>{c}</option>)}</Select></Field>
        </div>
      </Modal>
    </Page>
  );
};

export default Resources;
