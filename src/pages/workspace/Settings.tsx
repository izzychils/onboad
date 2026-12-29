import React, { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, Minus, Plus, Trash2 } from 'lucide-react';
import { SampleProvider, useSample } from '../../context/SampleContext';
import { useSession } from '../../context/SessionContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { ClosingPanel } from '../../components/finance/CloseQuarter';
import { SAMPLE, call, changed, query } from '../../lib/api/client';
import { forget, refresh, useApi, usePages } from '../../lib/api/query';
import type { AuditEvent, AuditPage, Brand, Roles as RolesAnswer, Unit } from '../../types/api';
import { dateTime, day, moneyInput, money, parseMoney } from '../../lib/format';
import { useSettled } from '../../lib/hooks';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { FormDialog, More, Problem, Waiting, useAct, useForm } from '../../components/ui/forms';
import { Badge, Button, Facts, Field, Input, Notice, Page, Panel, Row, RowList, SearchBox, Segmented, Select, TextArea, Toggle, UnitTag, useParam } from '../../components/ui/kit';
import { Modal } from '../../components/ui/overlay';

/* ------------------------------------------------------------- the company */

const Organisation: React.FC = () => {
  const { at, me, can, company, units } = useWorkspace();
  const form = useForm();
  const { act, busy } = useAct();
  const manage = can('settings.manage');
  const everyUnit = me.unitIds === 'all';
  const start = () => ({
    name: company.name,
    legalName: company.legalName,
    threshold: moneyInput(company.approvalThreshold ?? 0),
    basis: company.allocationBasis ?? '',
    sharedUnitId: company.sharedUnitId ?? '',
    openingDate: company.openingDate ?? '',
    shares: Object.fromEntries(units.map((u) => [u.id, String(Number(company.allocation?.find((a) => a.unitId === u.id)?.pct ?? 0) || '')])) as Record<string, string>,
  });
  const [draft, setDraft] = useState(start);
  // Someone else may have saved, or our own save came back with a new version.
  useEffect(() => {
    setDraft(start());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company.version]);
  const set = (change: Partial<typeof draft>) => setDraft((prev) => ({ ...prev, ...change }));
  const divided = Object.values(draft.shares).some((s) => Number(s) > 0);
  const total = Object.values(draft.shares).reduce((n, s) => n + (Number(s) || 0), 0);

  const bodyOf = (d: typeof draft) => ({
    name: d.name.trim(), legalName: d.legalName.trim(), approvalThreshold: parseMoney(d.threshold || '0') ?? 0, allocationBasis: d.basis.trim(), sharedUnitId: d.sharedUnitId, openingDate: d.openingDate,
    allocation: Object.entries(d.shares).filter(([, pct]) => Number(pct) > 0).map(([unitId, pct]) => ({ unitId, pct: Number(pct) })),
  });
  const save = async () => {
    const threshold = parseMoney(draft.threshold || '0');
    if (!draft.name.trim()) return form.refuse('The company needs a name.', 'name');
    if (threshold === null || threshold < 0) return form.refuse('Enter the approval limit as an amount in naira.', 'approvalThreshold');
    if (divided && total !== 100) return form.refuse(`Shared cost shares add up to ${total}%. They must add up to 100%.`, 'allocation');
    const before = bodyOf(start());
    const body = changed<typeof before>(before, bodyOf(draft));
    if (Object.keys(body).length === 0) return form.refuse('Nothing has changed yet.');
    await form.submit(() => call('PATCH', at('/settings'), { version: company.version, ...body }));
  };

  return (
    <>
      <Panel title="Company">
        <Problem problem={form.problem} onReload={() => setDraft(start())} />
        <div className="ob-form">
          <Field label="Name" error={form.errorOf('name')}><Input value={draft.name} maxLength={120} disabled={!manage} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Registered name"><Input value={draft.legalName} maxLength={120} disabled={!manage} onChange={(e) => set({ legalName: e.target.value })} /></Field>
          <Field label="Second approval above, in naira" hint="A payment above this needs two people." error={form.errorOf('approvalThreshold')}><Input inputMode="decimal" value={draft.threshold} disabled={!manage} onChange={(e) => set({ threshold: e.target.value })} /></Field>
          <Field label="The books start" hint="This can only move while the books are empty." error={form.errorOf('openingDate')}><Input type="date" value={draft.openingDate} disabled={!manage} onChange={(e) => set({ openingDate: e.target.value })} /></Field>
        </div>
        {everyUnit && (
          <>
            <h3 className="ob-subhead">Shared costs</h3>
            <div className="ob-form">
              <Field label="Shared costs are booked to"><Select value={draft.sharedUnitId} disabled={!manage} onChange={(e) => set({ sharedUnitId: e.target.value })}>{!company.sharedUnitId && <option value="">Not chosen yet</option>}{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
              <Field label="Why they are divided like this" hint="Shown beside every divided figure."><Input value={draft.basis} maxLength={200} disabled={!manage} onChange={(e) => set({ basis: e.target.value })} /></Field>
              {units.filter((u) => u.id !== draft.sharedUnitId || Number(draft.shares[u.id]) > 0).map((u) => (
                <Field key={u.id} label={`${u.name} share, %`}><Input type="number" min={0} max={100} step="any" value={draft.shares[u.id] ?? ''} placeholder="0" disabled={!manage} onChange={(e) => set({ shares: { ...draft.shares, [u.id]: e.target.value } })} /></Field>
              ))}
            </div>
            {divided && <p className={total === 100 ? 'ob-muted' : 'ob-problem'} role={total === 100 ? undefined : 'alert'}>{total === 100 ? 'The shares add up to 100%.' : total < 100 ? `${total}% so far, ${Math.round((100 - total) * 100) / 100}% left to give out.` : `${total}% is ${Math.round((total - 100) * 100) / 100}% too much.`}</p>}
          </>
        )}
        {manage && <p style={{ marginTop: '1rem' }}><Button tone="ink" disabled={form.busy} onClick={() => void save()}>{form.busy ? 'Saving' : 'Save changes'}</Button></p>}
      </Panel>
      <div className="ob-half">
        <ClosingPanel />
        <Panel title="Privacy and region">
          <div className="ob-switch"><span>Show contact details<small>Email and phone in the directory</small></span><Toggle label="Show contact details" checked={company.showContacts} disabled={!manage || busy} onChange={(showContacts) => void act(() => call('PATCH', at('/settings'), { version: company.version, showContacts }))} /></div>
          <Facts items={[['Main currency', `Nigerian naira (${company.baseCurrency})`], ['Time zone', company.timezone], ...(company.trialEndsAt ? [['Free trial ends', day(company.trialEndsAt)] as [string, React.ReactNode]] : [])]} />
        </Panel>
      </div>
    </>
  );
};

/* ------------------------------------------------------------------- units */

const KINDS: Unit['kind'][] = ['Product', 'Department', 'Cost centre'];
const BRAND_KEYS = ['tradingName', 'registeredName', 'email', 'phone', 'address', 'payTo', 'taxId', 'footer'] as const;
type BrandDraft = Record<(typeof BRAND_KEYS)[number], string>;
const brandOf = (brand?: Brand) => Object.fromEntries(BRAND_KEYS.map((k) => [k, brand?.[k] ?? ''])) as BrandDraft;

/** SchoolPaddi becomes SP, Shared services becomes SS. */
const prefixFrom = (name: string) => {
  const letters = name.replace(/[^A-Za-z ]/g, '');
  const capitals = letters.replace(/[^A-Z]/g, '');
  const starts = letters.trim().split(/\s+/).map((w) => w[0] ?? '').join('');
  return (capitals.length > 1 ? capitals : starts.length > 1 ? starts : letters.replace(/ /g, '').slice(0, 2)).slice(0, 4).toUpperCase();
};

const UnitDialog: React.FC<{ unit?: Unit; open: boolean; onClose: () => void }> = ({ unit, open, onClose }) => {
  const { at, members } = useWorkspace();
  const form = useForm();
  const { act, busy } = useAct();
  const picker = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState({ name: '', kind: 'Department' as Unit['kind'], legalEntity: '', leadId: '', invoicePrefix: '' });
  const [brand, setBrand] = useState<BrandDraft>(brandOf());
  const [typedPrefix, setTypedPrefix] = useState(false);
  const [problem, setProblem] = useState('');
  const start = () => ({ name: unit?.name ?? '', kind: unit?.kind ?? 'Department', legalEntity: unit?.legalEntity ?? '', leadId: unit?.leadId ?? '', invoicePrefix: unit?.invoicePrefix ?? '' });
  useEffect(() => {
    if (!open) return;
    setDraft(start());
    setBrand(brandOf(unit?.brand));
    setTypedPrefix(Boolean(unit));
    setProblem('');
    // Filled once, when the form opens. A new logo must not undo what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<typeof draft>) => setDraft((prev) => ({ ...prev, ...change }));
  const setName = (name: string) => set({ name, ...(typedPrefix ? {} : { invoicePrefix: prefixFrom(name) }) });

  const upload = (file?: File) => {
    if (!file || !unit) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return setProblem('Use a PNG, JPG or WebP picture.');
    if (file.size > 300 * 1024) return setProblem('Keep the logo under 300 KB.');
    setProblem('');
    const body = new FormData();
    body.append('file', file);
    void act(() => call('PUT', at(`/units/${unit.id}/logo`), body));
  };
  const save = async () => {
    if (!draft.name.trim()) return form.refuse('Give the unit a name.', 'name');
    if (!/^[A-Z]{2,4}$/.test(draft.invoicePrefix)) return form.refuse('The invoice prefix is two to four letters.', 'invoicePrefix');
    const body = { name: draft.name.trim(), kind: draft.kind, legalEntity: draft.legalEntity.trim(), leadId: draft.leadId || null, invoicePrefix: draft.invoicePrefix };
    const before = start();
    const texts = changed<BrandDraft>(brandOf(unit?.brand), brand);
    const saved = await form.submit(() =>
      unit
        ? call('PATCH', at(`/units/${unit.id}`), { version: unit.version, ...changed<typeof body>({ ...before, leadId: before.leadId || null }, body), ...(Object.keys(texts).length ? { brand: texts } : {}) })
        : call('POST', at('/units'), { ...body, leadId: draft.leadId || undefined })
    );
    if (saved) onClose();
  };
  const text = (key: keyof BrandDraft, label: string, extra: { hint?: string; type?: string; wide?: boolean; max?: number } = {}) => (
    <Field label={label} hint={extra.hint} wide={extra.wide} error={form.errorOf(`brand.${key}`)}><Input type={extra.type} maxLength={extra.max ?? 120} value={brand[key]} onChange={(e) => setBrand({ ...brand, [key]: e.target.value })} /></Field>
  );

  return (
    <FormDialog open={open} onClose={onClose} title={unit ? `Edit ${unit.name}` : 'New unit'} note={unit ? undefined : 'A product, a department or a place costs are booked to. You can add its branding afterwards.'} wide form={form} save={unit ? 'Save unit' : 'Add unit'} onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Name" error={form.errorOf('name')}><Input value={draft.name} maxLength={120} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Invoice prefix" hint="Two to four letters. Invoices start with it." error={form.errorOf('invoicePrefix')}><Input value={draft.invoicePrefix} maxLength={4} onChange={(e) => { setTypedPrefix(true); set({ invoicePrefix: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') }); }} /></Field>
        <Field label="Kind"><Select value={draft.kind} onChange={(e) => set({ kind: e.target.value as Unit['kind'] })}>{KINDS.map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <Field label="Led by" error={form.errorOf('leadId')}><Select value={draft.leadId} onChange={(e) => set({ leadId: e.target.value })}><option value="">Nobody yet</option>{members.filter((m) => m.status === 'active' || m.id === draft.leadId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Legal company behind it" wide><Input value={draft.legalEntity} maxLength={120} onChange={(e) => set({ legalEntity: e.target.value })} /></Field>
      </div>
      {unit && (
        <>
          <h3 className="ob-subhead">What invoices and receipts show</h3>
          <div className="ob-logo-pick">
            {unit.brand.logo ? <img src={unit.brand.logo} alt="Current logo" /> : <span aria-hidden>{(brand.tradingName || unit.name).slice(0, 2).toUpperCase()}</span>}
            <div>
              <Button size="sm" icon={ImagePlus} disabled={busy} onClick={() => picker.current?.click()}>{busy ? 'Saving' : unit.brand.logo ? 'Replace logo' : 'Upload logo'}</Button>
              {unit.brand.logo && <Button size="sm" tone="quiet" icon={Trash2} disabled={busy} onClick={() => void act(() => call('DELETE', at(`/units/${unit.id}/logo`)))}>Remove</Button>}
              <small className={problem ? 'ob-problem' : 'ob-muted'} role={problem ? 'alert' : undefined}>{problem || 'PNG, JPG or WebP, up to 300 KB. Saved straight away.'}</small>
            </div>
            <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          <div className="ob-form">
            {text('tradingName', 'Trading name')}
            {text('registeredName', 'Registered name')}
            {text('email', 'Billing email', { type: 'email' })}
            {text('phone', 'Phone')}
            {text('address', 'Address', { wide: true, max: 300 })}
            {text('payTo', 'Pay to', { hint: 'Printed on invoices so customers know where to pay.', max: 300 })}
            {text('taxId', 'Tax number')}
            <Field label="Footer note" wide error={form.errorOf('brand.footer')}><TextArea value={brand.footer} maxLength={300} onChange={(e) => setBrand({ ...brand, footer: e.target.value })} /></Field>
          </div>
        </>
      )}
    </FormDialog>
  );
};

const Units: React.FC = () => {
  const { units, me, can, personName } = useWorkspace();
  const manage = can('settings.manage');
  const [open, setOpen] = useState('');
  const [adding, setAdding] = useState(false);
  return (
    <Panel title="Units and branding" note="Each unit has its own name, logo and numbering on invoices and receipts" action={manage && me.unitIds === 'all' && <Button size="sm" icon={Plus} onClick={() => setAdding(true)}>New unit</Button>}>
      <RowList>
        {units.map((u) => <Row key={u.id} lead={u.brand.logo ? <img className="ob-unit-logo" src={u.brand.logo} alt="" /> : undefined} title={<UnitTag id={u.id} />} detail={[u.kind, u.leadId ? `led by ${personName(u.leadId)}` : 'no lead yet', `invoices start with ${u.invoicePrefix}`].join(', ')} end={manage && <Button size="sm" aria-label={`Edit ${u.name}`} onClick={() => setOpen(u.id)}>Edit</Button>} />)}
      </RowList>
      <UnitDialog key={open || 'none'} unit={units.find((u) => u.id === open)} open={Boolean(open)} onClose={() => setOpen('')} />
      <UnitDialog open={adding} onClose={() => setAdding(false)} />
    </Panel>
  );
};

/* ------------------------------------------------------- roles, connections */

const Roles: React.FC = () => {
  const { at, members } = useWorkspace();
  const page = useApi<RolesAnswer>(at('/roles'));
  return (
    <Panel title="Roles and access" note="What each role can do. Change someone's role from their page in People.">
      <Waiting of={page}>
        <div className="ob-matrix" tabIndex={0} aria-label="Roles and permissions table">
          <table>
            <thead><tr><th scope="col">Can they</th>{page.data?.roles.map((r) => <th key={r.key} scope="col">{r.name}<small>{members.filter((m) => m.accessRole === r.key && m.status === 'active').length || 'No one'}</small></th>)}</tr></thead>
            <tbody>
              {page.data?.permissions.map((p) => (
                <tr key={p.key}><th scope="row">{p.label}</th>{page.data?.roles.map((r) => { const on = r.permissions.includes(p.key); return <td key={r.key} className={on ? 'is-on' : ''}>{on ? <Check size={15} aria-label="Yes" /> : <Minus size={13} aria-label="No" />}</td>; })}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </Waiting>
    </Panel>
  );
};

const ConnectionList: React.FC = () => {
  const { view } = useSample();
  return (
    <>
      <Notice>This phase only records money. Onboad does not take payments, move money or hold gateway keys.</Notice>
      <Panel title="Connections">
        <RowList>
          {view.org.integrations.map((i) => <Row key={i.id} title={i.name} detail={i.description} end={<Badge tone={i.status === 'active' ? 'good' : i.status === 'disabled' ? 'bad' : 'neutral'}>{i.status === 'active' ? 'On' : i.status === 'disabled' ? 'Off in this phase' : 'Planned'}</Badge>} />)}
        </RowList>
      </Panel>
    </>
  );
};

const Integrations: React.FC = () => <SampleProvider><ConnectionList /></SampleProvider>;

/* ------------------------------------------------------------- audit trail */

const pickEvents = (answer: AuditPage) => answer.events;

const Audit: React.FC = () => {
  const { at, members } = useWorkspace();
  const [words, setWords] = useState('');
  const [who, setWho] = useState('all');
  const page = usePages<AuditEvent, AuditPage>(at(`/audit${query({ q: useSettled(words.trim(), 300), member: who, limit: 50 })}`), pickEvents);
  const columns: Column<AuditEvent>[] = [
    { id: 'action', label: 'What happened', cell: (e) => e.action },
    { id: 'object', label: 'To what', cell: (e) => e.object },
    // People who left are not in the directory, so the trail brings their names itself.
    { id: 'by', label: 'Who', cell: (e) => e.byName || 'Onboad' },
    { id: 'at', label: 'When', cell: (e) => dateTime(e.at) },
  ];
  return (
    <>
      <div className="ob-toolbar">
        <SearchBox value={words} onChange={setWords} placeholder="Search the audit trail" />
        <Select aria-label="Who" value={who} onChange={(e) => setWho(e.target.value)}><option value="all">Everyone</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
      </div>
      <Waiting of={page}>
        <DataTable label="Audit trail" rows={page.rows} columns={columns} rowId={(e) => e.id} pageSize={1000} empty={<Notice>Nothing matches.</Notice>} />
        <More of={page} />
      </Waiting>
    </>
  );
};

/* ------------------------------------------------- only on the sample site */

const SampleFacts: React.FC = () => {
  const { view } = useSample();
  return <Facts items={[['People', view.members.length], ['Transactions', view.transactions.length], ['Tasks', view.tasks.length], ['Messages you can see', view.messages.length], ['Approval limit', money(view.org.approvalThreshold)]]} />;
};

const Data: React.FC = () => {
  const { act, busy } = useAct();
  const { reload } = useSession();
  const [sure, setSure] = useState(false);
  const reset = async () => {
    await act(() => call('POST', '/sample-reset', {}));
    forget();
    await reload();
    await refresh();
    setSure(false);
  };
  return (
    <Panel title="Sample data" note="This site is not connected to a backend">
      <SampleProvider><SampleFacts /></SampleProvider>
      <p className="ob-muted" style={{ margin: '1rem 0' }}>Everything you change is saved in this browser only. Resetting puts back the original sample companies and removes your changes.</p>
      <Button onClick={() => setSure(true)}>Reset sample data</Button>
      <Modal open={sure} onClose={() => setSure(false)} title="Reset the sample data?" note="Your changes in both companies will be lost. This cannot be undone." footer={<><Button onClick={() => setSure(false)}>Keep my changes</Button><Button tone="danger" disabled={busy} onClick={() => void reset()}>Reset</Button></>}>
        <p className="ob-muted">You go back to the first sample person.</p>
      </Modal>
    </Panel>
  );
};

const TABS = [
  { id: 'organisation', label: 'Organisation', view: Organisation, need: 'settings.view', sample: false },
  { id: 'units', label: 'Units and branding', view: Units, need: 'settings.view', sample: false },
  { id: 'roles', label: 'Roles', view: Roles, need: 'settings.view', sample: false },
  { id: 'integrations', label: 'Connections', view: Integrations, need: 'settings.view', sample: true },
  { id: 'audit', label: 'Audit trail', view: Audit, need: 'audit.view', sample: false },
  { id: 'data', label: 'Sample data', view: Data, need: null, sample: true },
] as const;

const Settings: React.FC = () => {
  const { can } = useWorkspace();
  const open = TABS.filter((t) => (SAMPLE || !t.sample) && (!t.need || can(t.need)));
  const [tab, setTab] = useParam('tab', open[0]?.id ?? '');
  const active = open.find((t) => t.id === tab) ?? open[0];
  if (!active) return <Page title="Settings"><Notice>Your role does not show the settings of this company.</Notice></Page>;
  const View = active.view;
  return (
    <Page title="Settings" lead={can('settings.view') ? 'How this company is set up in Onboad.' : undefined}>
      {open.length > 1 && <Segmented label="Settings section" value={active.id as string} onChange={setTab} options={open.map(({ id, label }) => ({ id: id as string, label }))} />}
      <View key={active.id} />
    </Page>
  );
};

export default Settings;
