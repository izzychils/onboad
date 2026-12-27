import React, { useEffect, useRef, useState } from 'react';
import { Check, Download, ImagePlus, Minus, Trash2 } from 'lucide-react';
import { ActionError, useWorkspace } from '../../context/WorkspaceContext';
import type { AccessRole, AuditEvent, BrandProfile } from '../../types/workspace';
import { ALL_PERMISSIONS, PERMISSION_LABEL, ROLE_LABEL, ROLE_PERMISSIONS } from '../../lib/access';
import { toCsv } from '../../lib/csv';
import { dateTime, download, money, moneyInput, parseMoney, patch, quarterLabel, quarterOf, shiftQuarter, today } from '../../lib/format';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Badge, Button, Facts, Field, Input, Notice, Page, Panel, PersonChip, Row, RowList, SearchBox, Segmented, Select, TextArea, Toggle, UnitTag, useParam } from '../../components/ui/kit';
import { Modal } from '../../components/ui/overlay';

const Organisation: React.FC = () => {
  const { view, can, act, quarters } = useWorkspace();
  const { org } = view;
  const manage = can('settings.manage');
  const [draft, setDraft] = useState({ name: org.name, legalName: org.legalName, threshold: moneyInput(org.approvalThreshold), basis: org.allocationBasis });
  const [shares, setShares] = useState(org.allocation.map((a) => String(a.pct)));
  const total = shares.reduce((n, s) => n + (Number(s) || 0), 0);
  const save = () => act('Changed organisation settings', org.name, (data) => {
    const threshold = parseMoney(draft.threshold);
    if (!draft.name.trim()) throw new ActionError('The company needs a name.');
    if (threshold === null || threshold < 0) throw new ActionError('Enter the approval limit as an amount in naira.');
    if (total !== 100) throw new ActionError(`Shared cost shares add up to ${total}%. They must add up to 100%.`);
    return { ...data, org: { ...data.org, name: draft.name.trim(), legalName: draft.legalName.trim(), approvalThreshold: threshold, allocationBasis: draft.basis, allocation: org.allocation.map((a, i) => ({ ...a, pct: Number(shares[i]) })) } };
  }, 'Settings saved');
  const closable = quarters.filter((q) => q < quarterOf(today()) && !org.closedQuarters.includes(q));
  return (
    <>
      <Panel title="Company">
        <div className="ob-form">
          <Field label="Name"><Input value={draft.name} disabled={!manage} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <Field label="Registered name"><Input value={draft.legalName} disabled={!manage} onChange={(e) => setDraft({ ...draft, legalName: e.target.value })} /></Field>
          <Field label="Second approval above, in naira" hint="A payment above this needs two people."><Input inputMode="decimal" value={draft.threshold} disabled={!manage} onChange={(e) => setDraft({ ...draft, threshold: e.target.value })} /></Field>
          <Field label="How shared costs are split" hint="Shown beside every allocated figure."><Input value={draft.basis} disabled={!manage} onChange={(e) => setDraft({ ...draft, basis: e.target.value })} /></Field>
          {org.allocation.map((a, i) => (
            <Field key={a.unitId} label={`${view.units.find((u) => u.id === a.unitId)?.name ?? a.unitId} share, %`} error={i === org.allocation.length - 1 && total !== 100 ? `Adds up to ${total}%, not 100%` : undefined}>
              <Input type="number" min={0} max={100} value={shares[i]} disabled={!manage} onChange={(e) => setShares(shares.map((s, k) => (k === i ? e.target.value : s)))} />
            </Field>
          ))}
        </div>
        {manage && <p style={{ marginTop: '1rem' }}><Button tone="ink" onClick={save}>Save changes</Button></p>}
      </Panel>
      <div className="ob-half">
        <Panel title="Accounting">
          <Facts items={[['Main currency', 'Nigerian naira (NGN)'], ['Time zone', org.timezone], ['Books start', org.openingDate], ['Closed quarters', org.closedQuarters.map(quarterLabel).join(', ') || 'None']]} />
          {can('finance.close') && closable.length > 0 && <p style={{ marginTop: '1rem' }}>{closable.map((q) => <Button key={q} onClick={() => act('Closed a quarter', quarterLabel(q), (data) => ({ ...data, org: { ...data.org, closedQuarters: [...data.org.closedQuarters, q] } }), `${quarterLabel(q)} is closed`)}>Close {quarterLabel(q)}</Button>)}</p>}
          {closable.length === 0 && <p className="ob-muted" style={{ marginTop: '1rem' }}>{quarterLabel(quarterOf(today()))} can be closed once {quarterLabel(shiftQuarter(quarterOf(today()), 1))} starts.</p>}
        </Panel>
        <Panel title="Privacy">
          <div className="ob-switch"><span>Show contact details<small>Email and phone in the directory and search</small></span><Toggle label="Show contact details" checked={org.showContacts} disabled={!manage} onChange={(showContacts) => act('Changed contact visibility', showContacts ? 'Shown' : 'Hidden', (data) => ({ ...data, org: { ...data.org, showContacts } }))} /></div>
        </Panel>
      </div>
    </>
  );
};

const Units: React.FC = () => {
  const { view, can, act, personName } = useWorkspace();
  const manage = can('settings.manage');
  const [open, setOpen] = useState('');
  const unit = view.units.find((u) => u.id === open);
  const [draft, setDraft] = useState<BrandProfile | null>(null);
  const [prefix, setPrefix] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => { if (unit) { setDraft(unit.brand); setPrefix(unit.invoicePrefix); setProblem(''); } }, [unit]);

  const pick = (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return setProblem('Use a PNG, JPG or WebP picture.');
    if (file.size > 300 * 1024) return setProblem('Keep the logo under 300 KB.');
    const reader = new FileReader();
    reader.onload = () => { setProblem(''); setDraft((prev) => prev && { ...prev, logo: String(reader.result) }); };
    reader.readAsDataURL(file);
  };
  const save = () => {
    const ok = unit && draft && act('Changed branding', unit.name, (data) => {
      if (!/^[A-Z]{2,4}$/.test(prefix)) throw new ActionError('The invoice prefix is two to four capital letters.');
      if (data.units.some((u) => u.id !== unit.id && u.invoicePrefix === prefix)) throw new ActionError(`${prefix} is already used by another unit.`);
      return { ...data, units: patch(data.units, unit.id, { brand: draft, invoicePrefix: prefix }) };
    }, 'Branding saved. New and draft invoices use it');
    if (ok) setOpen('');
  };
  const set = (change: Partial<BrandProfile>) => setDraft((prev) => prev && { ...prev, ...change });
  return (
    <Panel title="Units and branding" note="Each unit has its own name, logo and numbering on invoices and receipts">
      <RowList>
        {view.units.map((u) => <Row key={u.id} lead={u.brand.logo ? <img className="ob-unit-logo" src={u.brand.logo} alt="" /> : undefined} title={<UnitTag id={u.id} />} detail={`${u.kind}, led by ${personName(u.leadId)}, invoices start with ${u.invoicePrefix}`} end={manage && <Button size="sm" onClick={() => setOpen(u.id)}>Edit</Button>} />)}
      </RowList>
      <Modal open={Boolean(unit)} onClose={() => setOpen('')} title={`${unit?.name ?? ''} branding`} wide footer={<><Button onClick={() => setOpen('')}>Cancel</Button><Button tone="ink" onClick={save}>Save branding</Button></>}>
        {draft && (
          <>
            <div className="ob-logo-pick">
              {draft.logo ? <img src={draft.logo} alt="Current logo" /> : <span aria-hidden>{draft.tradingName.slice(0, 2).toUpperCase()}</span>}
              <div>
                <Button size="sm" icon={ImagePlus} onClick={() => picker.current?.click()}>{draft.logo ? 'Replace logo' : 'Upload logo'}</Button>
                {draft.logo && <Button size="sm" tone="quiet" icon={Trash2} onClick={() => set({ logo: undefined })}>Remove</Button>}
                <small className={problem ? 'ob-problem' : 'ob-muted'} role={problem ? 'alert' : undefined}>{problem || 'PNG, JPG or WebP, up to 300 KB'}</small>
              </div>
              <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => pick(e.target.files?.[0])} />
            </div>
            <div className="ob-form">
              <Field label="Trading name"><Input value={draft.tradingName} onChange={(e) => set({ tradingName: e.target.value })} /></Field>
              <Field label="Registered name"><Input value={draft.registeredName} onChange={(e) => set({ registeredName: e.target.value })} /></Field>
              <Field label="Billing email"><Input type="email" value={draft.email} onChange={(e) => set({ email: e.target.value })} /></Field>
              <Field label="Phone"><Input value={draft.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
              <Field label="Address" wide><Input value={draft.address} onChange={(e) => set({ address: e.target.value })} /></Field>
              <Field label="Pay to" hint="Printed on invoices so customers know where to pay."><Input value={draft.payTo} onChange={(e) => set({ payTo: e.target.value })} /></Field>
              <Field label="Tax number"><Input value={draft.taxId} onChange={(e) => set({ taxId: e.target.value })} /></Field>
              <Field label="Invoice prefix"><Input value={prefix} maxLength={4} onChange={(e) => setPrefix(e.target.value.toUpperCase())} /></Field>
              <Field label="Footer note" wide><TextArea value={draft.footer} onChange={(e) => set({ footer: e.target.value })} /></Field>
            </div>
          </>
        )}
      </Modal>
    </Panel>
  );
};

const Roles: React.FC = () => {
  const { view } = useWorkspace();
  const roles = Object.keys(ROLE_LABEL) as AccessRole[];
  return (
    <Panel title="Roles and access" note="What each role can do. Change someone's role from their page in People.">
      <div className="ob-matrix" tabIndex={0} aria-label="Roles and permissions table">
        <table>
          <thead><tr><th scope="col">Can they</th>{roles.map((r) => <th key={r} scope="col">{ROLE_LABEL[r]}<small>{view.members.filter((m) => m.accessRole === r && m.status === 'active').length || 'No one'}</small></th>)}</tr></thead>
          <tbody>
            {ALL_PERMISSIONS.map((p) => (
              <tr key={p}><th scope="row">{PERMISSION_LABEL[p]}</th>{roles.map((r) => { const on = ROLE_PERMISSIONS[r].includes(p); return <td key={r} className={on ? 'is-on' : ''}>{on ? <Check size={15} aria-label="Yes" /> : <Minus size={13} aria-label="No" />}</td>; })}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
};

const Integrations: React.FC = () => {
  const { view } = useWorkspace();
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

const Audit: React.FC = () => {
  const { view, can, personName } = useWorkspace();
  const [query, setQuery] = useState('');
  const [who, setWho] = useState('all');
  const rows = view.audit.filter((e) => (who === 'all' || e.by === who) && `${e.action} ${e.object}`.toLowerCase().includes(query.trim().toLowerCase()));
  const columns: Column<AuditEvent>[] = [
    { id: 'action', label: 'What happened', cell: (e) => e.action, sort: (e) => e.action },
    { id: 'object', label: 'To what', cell: (e) => e.object, sort: (e) => e.object },
    { id: 'by', label: 'Who', cell: (e) => <PersonChip id={e.by} />, sort: (e) => personName(e.by) },
    { id: 'at', label: 'When', cell: (e) => dateTime(e.at), sort: (e) => e.at },
  ];
  return (
    <>
      <div className="ob-toolbar">
        <SearchBox value={query} onChange={setQuery} placeholder="Search the audit trail" />
        <Select aria-label="Who" value={who} onChange={(e) => setWho(e.target.value)}><option value="all">Everyone</option>{Array.from(new Set(view.audit.map((e) => e.by))).map((id) => <option key={id} value={id}>{personName(id)}</option>)}</Select>
        {can('export') && <Button icon={Download} onClick={() => download('audit-trail.csv', toCsv([['When', 'Who', 'Action', 'Object'], ...rows.map((e) => [dateTime(e.at), personName(e.by), e.action, e.object])]))}>Download CSV</Button>}
      </div>
      <DataTable label="Audit trail" rows={rows} columns={columns} rowId={(e) => e.id} initialSort={{ id: 'at', desc: true }} pageSize={15} empty={<Notice>Nothing matches.</Notice>} />
    </>
  );
};

const Data: React.FC = () => {
  const { view, resetDemo } = useWorkspace();
  const [sure, setSure] = useState(false);
  return (
    <Panel title="Sample data" note="This workspace is not connected to a server yet">
      <Facts items={[['People', view.members.length], ['Transactions', view.transactions.length], ['Tasks', view.tasks.length], ['Messages you can see', view.messages.length], ['Approval limit', money(view.org.approvalThreshold)]]} />
      <p className="ob-muted" style={{ margin: '1rem 0' }}>Everything you change is saved in this browser only. Resetting puts back the original sample companies and removes your changes.</p>
      <Button onClick={() => setSure(true)}>Reset sample data</Button>
      <Modal open={sure} onClose={() => setSure(false)} title="Reset the sample data?" note="Your changes in both companies will be lost. This cannot be undone." footer={<><Button onClick={() => setSure(false)}>Keep my changes</Button><Button tone="danger" onClick={() => { resetDemo(); setSure(false); }}>Reset</Button></>}>
        <p className="ob-muted">You will stay signed in as the same sample person.</p>
      </Modal>
    </Panel>
  );
};

const TABS = [
  { id: 'organisation', label: 'Organisation', view: Organisation, need: 'settings.view' },
  { id: 'units', label: 'Units and branding', view: Units, need: 'settings.view' },
  { id: 'roles', label: 'Roles', view: Roles, need: 'settings.view' },
  { id: 'integrations', label: 'Connections', view: Integrations, need: 'settings.view' },
  { id: 'audit', label: 'Audit trail', view: Audit, need: 'audit.view' },
  { id: 'data', label: 'Sample data', view: Data, need: null },
] as const;

const Settings: React.FC = () => {
  const { can } = useWorkspace();
  const open = TABS.filter((t) => !t.need || can(t.need));
  const [tab, setTab] = useParam('tab', open[0].id);
  const active = open.find((t) => t.id === tab) ?? open[0];
  const View = active.view;
  return (
    <Page title="Settings" lead={can('settings.view') ? 'How this company is set up in Onboad.' : undefined}>
      {open.length > 1 && <Segmented label="Settings section" value={active.id as string} onChange={setTab} options={open.map(({ id, label }) => ({ id: id as string, label }))} />}
      <View key={active.id} />
    </Page>
  );
};

export default Settings;
