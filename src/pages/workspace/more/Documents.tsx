import React, { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, FileSpreadsheet, FileText, Film, Folder, FolderOpen, FolderPlus, Image as ImageIcon, Lock, Presentation, RotateCcw, Trash2, Upload } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { AccessRole, Cabinet, FileDoc } from '../../../types/workspace';
import { ROLE_LABEL } from '../../../lib/access';
import { dateTime, day, fileSize, patch, plural, relativeDay, uid } from '../../../lib/format';
import { useCreateFlag, useOrgNavigate, useOrgPath } from '../../../lib/hooks';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Badge, Button, Empty, Facts, Field, Input, LinkButton, Notice, Page, Panel, PersonChip, Pill, Row, RowList, SearchBox, Select, Tick, rise, stagger, useParam } from '../../../components/ui/kit';
import { Drawer, Modal } from '../../../components/ui/overlay';

const FORMATS: Record<string, FileDoc['format']> = { pdf: 'PDF', docx: 'DOCX', doc: 'DOCX', xlsx: 'XLSX', xls: 'XLSX', png: 'PNG', jpg: 'PNG', jpeg: 'PNG', csv: 'CSV', mp4: 'MP4', pptx: 'PPTX' };
const ICONS = { PDF: FileText, DOCX: FileText, XLSX: FileSpreadsheet, CSV: FileSpreadsheet, PNG: ImageIcon, MP4: Film, PPTX: Presentation };
const LIMIT = 50 * 1024 * 1024;
const RESTORE_DAYS = 30;
const extension = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';
const latest = (file: FileDoc) => file.versions[file.versions.length - 1];

const LINK_PATH = { customer: 'customers/', task: 'work/tasks?open=', contract: 'contracts?open=', goal: 'work/goals?open=', transaction: 'finance/transactions?open=' };

const Documents: React.FC = () => {
  const { cabinetId = '' } = useParams();
  const { view, me, can, act, personName } = useWorkspace();
  const go = useOrgNavigate();
  const { to } = useOrgPath();
  const bin = cabinetId === 'bin';
  const readOnly = me.accessRole === 'auditor';
  const manage = can('documents.manage');
  const [open, setOpen] = useParam('open');
  const [tag, setTag] = useParam('tag');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useCreateFlag(!readOnly);
  const [over, setOver] = useState(false);
  const [folderForm, setFolderForm] = useState(false);
  const [folder, setFolder] = useState({ name: '', access: 'company' as Cabinet['access'], roles: [] as AccessRole[] });
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const [tags, setTags] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const versionPicker = useRef<HTMLInputElement>(null);

  const cabinet = view.cabinets.find((c) => c.id === cabinetId);
  const children = view.cabinets.filter((c) => c.parentId === (cabinet?.id ?? null));
  const trail: Cabinet[] = [];
  for (let at = cabinet; at; at = view.cabinets.find((c) => c.id === at?.parentId)) trail.unshift(at);
  const inside = (id: string): string[] => [id, ...view.cabinets.filter((c) => c.parentId === id).flatMap((c) => inside(c.id))];
  const words = query.trim().toLowerCase();
  const live = view.files.filter((f) => !f.trashedAt);
  const scope = bin ? view.files.filter((f) => f.trashedAt) : cabinet ? live.filter((f) => (words || tag ? inside(cabinet.id).includes(f.cabinetId) : f.cabinetId === cabinet.id)) : live;
  const shown = scope.filter((f) => (!tag || f.tags.includes(tag)) && `${f.title} ${f.tags.join(' ')} ${f.text} ${f.format}`.toLowerCase().includes(words));
  const allTags = Array.from(new Set(scope.flatMap((f) => f.tags))).sort();
  const file = view.files.find((f) => f.id === open);
  const mayChange = (f: FileDoc) => !readOnly && (manage || f.ownerId === me.id);
  const place = target || cabinet?.id || view.cabinets[0]?.id || '';

  const check = (f: File) => {
    if (!FORMATS[extension(f.name)]) throw new ActionError(`${f.name} is not a type we keep. Use PDF, Word, Excel, CSV, PowerPoint, PNG, JPG or MP4.`);
    if (f.size > LIMIT) throw new ActionError(`${f.name} is ${fileSize(f.size)}. The limit is 50 MB.`);
  };
  const upload = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const ok = act('Added documents', files.map((f) => f.name).join(', '), (data, context) => {
      files.forEach(check);
      const added = files.map((f): FileDoc => ({
        id: uid('f'), cabinetId: place, title: f.name.replace(/\.[^.]+$/, ''), format: FORMATS[extension(f.name)], ownerId: me.id, tags: tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean), linked: [], text: '',
        versions: [{ version: 1, at: context.now, by: me.id, size: f.size, note: note.trim() || 'First version' }],
      }));
      return { ...data, files: [...added, ...data.files] };
    }, `${plural(files.length, 'document')} added`);
    if (ok) { setAdding(false); setNote(''); setTags(''); if (!cabinet) go(`documents/${place}`); }
  };
  const addVersion = (f: FileDoc, picked?: File) => {
    if (!picked) return;
    act('Added a new version', f.title, (data, context) => {
      check(picked);
      if (FORMATS[extension(picked.name)] !== f.format) throw new ActionError(`A new version has to be ${f.format} as well.`);
      return { ...data, files: patch(data.files, f.id, { versions: [...f.versions, { version: latest(f).version + 1, at: context.now, by: me.id, size: picked.size, note: `Uploaded from ${picked.name}` }] }) };
    }, 'New version saved. The old one is kept');
  };
  const restore = (f: FileDoc, version: number) =>
    act('Restored an older version', `${f.title}, version ${version}`, (data, context) => {
      const old = f.versions.find((v) => v.version === version);
      if (!old) throw new ActionError('That version is gone.');
      return { ...data, files: patch(data.files, f.id, { versions: [...f.versions, { ...old, version: latest(f).version + 1, at: context.now, by: me.id, note: `Restored from version ${version}` }] }) };
    }, `Version ${version} is the latest again`);
  const trash = (f: FileDoc) => { if (act('Moved a document to the bin', f.title, (data, context) => ({ ...data, files: patch(data.files, f.id, { trashedAt: context.now }) }), `In the bin for ${RESTORE_DAYS} days`)) setOpen(''); };
  const recover = (f: FileDoc) => act('Recovered a document', f.title, (data) => ({ ...data, files: patch(data.files, f.id, { trashedAt: undefined }) }), 'Back where it was');
  const makeFolder = () => {
    const id = uid('cab');
    const ok = act('Made a cabinet', folder.name, (data) => {
      if (!folder.name.trim()) throw new ActionError('Give the cabinet a name.');
      if (folder.access === 'restricted' && folder.roles.length === 0) throw new ActionError('Choose at least one role that may open it.');
      return { ...data, cabinets: [...data.cabinets, { id, name: folder.name.trim(), parentId: cabinet?.id ?? null, access: folder.access, roles: Array.from(new Set([...folder.roles, me.accessRole])), memberIds: [me.id] }] };
    }, 'Cabinet made');
    if (ok) { setFolderForm(false); setFolder({ name: '', access: 'company', roles: [] }); go(`documents/${id}`); }
  };

  const columns: Column<FileDoc>[] = [
    { id: 'title', label: 'Document', cell: (f) => { const Icon = ICONS[f.format]; return <span className="ob-file"><i data-format={f.format}><Icon size={16} aria-hidden /></i><span className="ob-cell-two">{f.title}<small>{f.format}, {fileSize(latest(f).size)}</small></span></span>; }, sort: (f) => f.title },
    { id: 'tags', label: 'Tags', cell: (f) => <span className="ob-chips">{f.tags.slice(0, 2).map((t) => <Pill key={t}>{t}</Pill>)}</span>, minor: true },
    { id: 'owner', label: 'Owner', cell: (f) => <PersonChip id={f.ownerId} />, sort: (f) => personName(f.ownerId), minor: true },
    { id: 'version', label: 'Version', cell: (f) => String(latest(f).version), align: 'end', sort: (f) => latest(f).version, minor: true },
    { id: 'at', label: bin ? 'Binned' : 'Changed', cell: (f) => day(f.trashedAt ?? latest(f).at), sort: (f) => f.trashedAt ?? latest(f).at },
  ];

  if (cabinetId && !cabinet && !bin) return <Page title="Documents"><Empty icon={Lock} title="You cannot open this cabinet" action={<LinkButton to={to('documents')}>All documents</LinkButton>}>It may be limited to certain roles. Ask the person who shared it with you.</Empty></Page>;

  return (
    <Page
      title={bin ? 'Bin' : cabinet?.name ?? 'Documents'}
      lead={bin ? `Things stay here for ${RESTORE_DAYS} days, so a mistake is easy to undo.` : 'One place for every file, with old versions kept and private things kept private.'}
      aside={!bin && <>{manage && <Button icon={FolderPlus} onClick={() => setFolderForm(true)}>New cabinet</Button>}{!readOnly && <Button tone="ink" icon={Upload} onClick={() => setAdding(true)}>Add documents</Button>}</>}
    >
      <nav className="ob-trail" aria-label="Where you are">
        <Link to={to('documents')} aria-current={!cabinetId ? 'page' : undefined}>All documents</Link>
        {trail.map((c) => <React.Fragment key={c.id}><ChevronRight size={13} aria-hidden /><Link to={to(`documents/${c.id}`)} aria-current={c.id === cabinetId ? 'page' : undefined}>{c.name}</Link></React.Fragment>)}
        <Link to={to('documents/bin')} className="ob-trail-bin" aria-current={bin ? 'page' : undefined}><Trash2 size={13} aria-hidden /> Bin</Link>
      </nav>
      {!bin && children.length > 0 && !words && !tag && (
        <motion.ul className="ob-cabinets" variants={stagger}>
          {children.map((c) => (
            <motion.li key={c.id} variants={rise} whileHover={{ y: -4 }}>
              <Link to={to(`documents/${c.id}`)} className="ob-cabinet"><span className="ob-cabinet-icon"><Folder size={22} aria-hidden /><FolderOpen size={22} aria-hidden /></span><strong>{c.name}</strong><small>{plural(live.filter((f) => inside(c.id).includes(f.cabinetId)).length, 'document')}{c.access === 'restricted' && <> <Lock size={11} aria-hidden /> Limited</>}</small></Link>
            </motion.li>
          ))}
        </motion.ul>
      )}
      <div className="ob-toolbar">
        <SearchBox value={query} onChange={setQuery} placeholder={cabinet ? `Search in ${cabinet.name}` : 'Title, tag or words inside'} />
        <div className="ob-chips">{allTags.slice(0, 9).map((t) => <button key={t} type="button" aria-pressed={tag === t} className={`ob-chip ${tag === t ? 'is-on' : ''}`} onClick={() => setTag(tag === t ? '' : t)}>{t}</button>)}</div>
      </div>
      {(shown.length > 0 || bin || words || tag || !children.length) && <DataTable label="Documents" rows={shown} columns={columns} rowId={(f) => f.id} onOpen={(f) => setOpen(f.id)} initialSort={{ id: 'at', desc: true }} empty={<Empty icon={bin ? Trash2 : FolderOpen} title={bin ? 'The bin is empty' : words || tag ? 'No documents match' : 'Nothing in this cabinet yet'}>{bin ? 'Documents you remove will wait here.' : words || tag ? 'Try another word or tag.' : 'Add the first document.'}</Empty>} />}

      {file && (
        <Drawer open onClose={() => setOpen('')} title={file.title} note={`${file.format}, ${fileSize(latest(file).size)}`} footer={mayChange(file) && (file.trashedAt ? <Button tone="ink" icon={RotateCcw} onClick={() => recover(file)}>Put it back</Button> : <><Button tone="quiet" icon={Trash2} onClick={() => trash(file)}>Move to bin</Button><Button tone="ink" icon={Upload} onClick={() => versionPicker.current?.click()}>New version</Button></>)}>
          {file.trashedAt && <Notice tone="warn">Binned {relativeDay(file.trashedAt).toLowerCase()}.</Notice>}
          <div className="ob-doc-preview" data-format={file.format} aria-hidden>{React.createElement(ICONS[file.format], { size: 30 })}<i /><i /><i /><i /></div>
          <Facts items={[['Owner', personName(file.ownerId)], ['Cabinet', view.cabinets.find((c) => c.id === file.cabinetId)?.name ?? 'Unknown'], ['Last changed', dateTime(latest(file).at)], ['Tags', file.tags.join(', ') || 'None']]} />
          {file.linked.length > 0 && <section><h3 className="ob-h3">Linked to</h3><RowList>{file.linked.map((l) => { const name = l.kind === 'customer' ? view.customers.find((c) => c.id === l.id)?.name : l.kind === 'contract' ? view.contracts.find((c) => c.id === l.id)?.title : l.kind === 'task' ? view.tasks.find((t) => t.id === l.id)?.title : l.kind === 'goal' ? view.goals.find((g) => g.id === l.id)?.title : view.transactions.find((t) => t.id === l.id)?.ref; return name ? <Row key={l.id} title={name} detail={l.kind[0].toUpperCase() + l.kind.slice(1)} to={to(`${LINK_PATH[l.kind]}${l.id}`)} /> : null; })}</RowList></section>}
          {mayChange(file) && !file.trashedAt && <div className="ob-form"><Field label="Move to" wide><Select value={file.cabinetId} onChange={(e) => act('Moved a document', file.title, (data) => ({ ...data, files: patch(data.files, file.id, { cabinetId: e.target.value }) }), 'Moved')}>{view.cabinets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field></div>}
          <section>
            <h3 className="ob-h3">{plural(file.versions.length, 'version')}</h3>
            <ol className="ob-versions">
              <AnimatePresence initial={false}>
                {[...file.versions].reverse().map((v, i) => (
                  <motion.li key={v.version} layout initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}>
                    <b>{v.version}</b><div><strong>{v.note}</strong><small>{personName(v.by)}, {dateTime(v.at)}, {fileSize(v.size)}</small></div>
                    {i === 0 ? <Badge tone="good">Latest</Badge> : mayChange(file) && !file.trashedAt && <Button size="sm" tone="quiet" onClick={() => restore(file, v.version)}>Restore</Button>}
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>
          </section>
          <input ref={versionPicker} type="file" hidden onChange={(e) => { addVersion(file, e.target.files?.[0]); e.target.value = ''; }} />
        </Drawer>
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title="Add documents" note="In this sample workspace we keep the file's name, size and history. The file itself never leaves your computer.">
        <div className="ob-form">
          <Field label="Cabinet" wide><Select value={place} onChange={(e) => setTarget(e.target.value)}>{view.cabinets.map((c) => <option key={c.id} value={c.id}>{c.parentId ? `${view.cabinets.find((p) => p.id === c.parentId)?.name}, ${c.name}` : c.name}</option>)}</Select></Field>
          <Field label="Tags" hint="Separate with commas."><Input value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
          <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="First version" /></Field>
        </div>
        <button type="button" className={`ob-drop ${over ? 'is-over' : ''}`} onClick={() => picker.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); }}>
          <Upload size={22} aria-hidden /><strong>Drop files here, or choose them</strong><span>PDF, Word, Excel, CSV, PowerPoint, PNG, JPG or MP4. Up to 50 MB each.</span>
        </button>
        <input ref={picker} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
      </Modal>
      <Modal open={folderForm} onClose={() => setFolderForm(false)} title={cabinet ? `New cabinet in ${cabinet.name}` : 'New cabinet'} footer={<><Button onClick={() => setFolderForm(false)}>Cancel</Button><Button tone="ink" onClick={makeFolder}>Make cabinet</Button></>}>
        <div className="ob-form">
          <Field label="Name" wide><Input value={folder.name} onChange={(e) => setFolder({ ...folder, name: e.target.value })} /></Field>
          <Field label="Who can open it?" wide hint={cabinet?.access === 'restricted' ? `Nobody outside ${cabinet.name} can open it either way.` : undefined}><Select value={folder.access} onChange={(e) => setFolder({ ...folder, access: e.target.value as Cabinet['access'] })}><option value="company">Everyone who can see this place</option><option value="restricted">Only some roles</option></Select></Field>
        </div>
        {folder.access === 'restricted' && <Panel bare><ul className="ob-pick-roles">{(Object.keys(ROLE_LABEL) as AccessRole[]).map((r) => <li key={r}><Tick checked={folder.roles.includes(r)} onChange={() => setFolder({ ...folder, roles: folder.roles.includes(r) ? folder.roles.filter((x) => x !== r) : [...folder.roles, r] })} label={ROLE_LABEL[r]} /><span>{ROLE_LABEL[r]}</span></li>)}</ul></Panel>}
      </Modal>
    </Page>
  );
};

export default Documents;
