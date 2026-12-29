import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, FileSpreadsheet, Upload } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { SAMPLE, call } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { BankImport, ColumnField, ImportLine, ImportPreview } from '../../../types/api';
import { addDays, dateTime, day, money, parseMoney, plural, today } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { useAccounts } from '../../../components/finance/accounts';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Problem, Waiting, useForm } from '../../../components/ui/forms';
import { Badge, Button, Empty, Field, Input, LinkButton, Notice, Page, Panel, Row, RowList, Select, Stat, Stats, useParam } from '../../../components/ui/kit';

const STEPS = ['Choose a file', 'Match the columns', 'Check and import'];
const COLUMNS: Array<{ id: ColumnField; label: string }> = [
  { id: 'date', label: 'Date' }, { id: 'narration', label: "The bank's text" }, { id: 'debit', label: 'Money out' }, { id: 'credit', label: 'Money in' }, { id: 'amount', label: 'Amount, with plus and minus' }, { id: 'reference', label: 'Reference' },
];
const STATE = { ready: ['good', 'Ready'], repeated: ['neutral', 'Already imported'], rejected: ['bad', 'Cannot be read'] } as const;

/** A small statement in the shape Nigerian banks export, with one line that cannot be read. */
const sampleFile = () => {
  const d = (back: number) => addDays(today(), -back).split('-').reverse().join('/');
  const text = [
    'Trans Date,Narration,Debit,Credit,Reference',
    `${d(3)},TRF FROM HARBOUR VIEW COLLEGE,,"150,000.00",FT-SAMPLE-001`,
    `${d(3)},"POS PURCHASE, STATIONERY","12,400.00",,FT-SAMPLE-002`,
    `${d(2)},SMS ALERT CHARGES,520.00,,`,
    `${d(2)},SMS ALERT CHARGES,520.00,,`,
    '31/02/2026,TRF TO CLOUDBASE,"8,000.00",,FT-SAMPLE-004',
    `${d(1)},TRF FROM ADUNNI KITCHENS,,"344,000.00",FT-SAMPLE-005`,
  ].join('\n');
  return new File([text], 'sample-statement.csv', { type: 'text/csv' });
};

const Import: React.FC = () => {
  const { at, me, personName } = useWorkspace();
  const { to } = useOrgPath();
  const { banks, account } = useAccounts();
  // The address keeps the import, so loading the page again goes on where it was.
  const [importId, setImportId] = useParam('import');
  const [picked, setPicked] = useState('');
  const [mapping, setMapping] = useState<BankImport['mapping']>({});
  const [remap, setRemap] = useState(false);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [balance, setBalance] = useState({ opening: '', closing: '' });
  const [done, setDone] = useState<BankImport | null>(null);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const form = useForm();

  const whole = me.unitIds === 'all';
  const page = useApi<ImportPreview>(importId && whole && !done ? at(`/bank/imports/${importId}`) : null);
  const earlier = useApi<BankImport[]>(whole ? at('/bank/imports') : null);
  const file = page.data;
  useEffect(() => { if (file) setMapping(file.mapping); }, [file]);

  const accountId = picked || banks[0]?.id || '';
  const step = done ? 2 : !file ? 0 : file.needsColumns || remap ? 1 : 2;

  const upload = async (chosen?: File) => {
    if (!chosen) return;
    if (!/\.csv$/i.test(chosen.name)) return form.refuse('This is not a CSV file. In Excel, choose Save as, then CSV.', 'file');
    if (chosen.size > 10 * 1024 * 1024) return form.refuse('Keep the file under 10 MB. Split it by month.', 'file');
    const body = new FormData();
    body.append('file', chosen);
    body.append('accountId', accountId);
    const read = await form.submit(() => call<ImportPreview>('POST', at('/bank/imports'), body), '');
    if (!read) return;
    setSkip(new Set());
    setBalance({ opening: '', closing: '' });
    setRemap(false);
    setDone(null);
    setImportId(read.id);
  };
  const saveColumns = async () => {
    if (!file) return;
    if (!mapping.date) return form.refuse('Choose the column with the date.', 'mapping');
    if (!mapping.amount && !(mapping.debit && mapping.credit)) return form.refuse('Choose the amount column, or money out and money in.', 'mapping');
    const chosen = Object.fromEntries(Object.entries(mapping).filter(([, name]) => name));
    if (await form.submit(() => call<ImportPreview>('PUT', at(`/bank/imports/${file.id}/mapping`), { version: file.version, mapping: chosen }), '')) setRemap(false);
  };
  const good = file?.rows.filter((r) => r.state === 'ready' && !skip.has(String(r.line))) ?? [];
  const confirm = async () => {
    if (!file) return;
    const [opening, closing] = [parseMoney(balance.opening), parseMoney(balance.closing)];
    const saved = await form.submit(() =>
      call<BankImport>('POST', at(`/bank/imports/${file.id}/confirm`), {
        version: file.version, leaveOut: Array.from(skip, Number), ...(balance.opening.trim() && opening !== null ? { openingBalance: opening } : {}), ...(balance.closing.trim() && closing !== null ? { closingBalance: closing } : {}),
      })
    );
    if (saved) setDone(saved);
  };
  const restart = () => { setDone(null); setRemap(false); setImportId(''); form.clear(); };

  const currency = account(file?.accountId ?? accountId)?.currency;
  const columns: Column<ImportLine>[] = [
    { id: 'line', label: 'Row', cell: (r) => r.line, sort: (r) => r.line, minor: true },
    { id: 'date', label: 'Date', cell: (r) => (r.date ? day(r.date) : 'Not a date') },
    { id: 'what', label: "The bank's text", cell: (r) => <span className="ob-cell-two">{r.narration || 'Empty'}<small>{r.reference}</small></span> },
    { id: 'state', label: 'Result', cell: (r) => <Badge tone={skip.has(String(r.line)) ? 'neutral' : STATE[r.state][0]}>{skip.has(String(r.line)) ? 'Left out' : r.problem || STATE[r.state][1]}</Badge> },
    { id: 'amount', label: 'Amount', align: 'end', cell: (r) => (r.amount === null ? '' : <span className={`ob-num ${r.amount > 0 ? 'ob-in' : ''}`}>{r.amount > 0 ? '+' : ''}{money(r.amount, currency)}</span>) },
    { id: 'skip', label: '', align: 'end', cell: (r) => r.state === 'ready' && <Button size="sm" tone="quiet" onClick={() => setSkip((prev) => { const next = new Set(prev); const id = String(r.line); if (next.has(id)) next.delete(id); else next.add(id); return next; })}>{skip.has(String(r.line)) ? 'Bring back' : 'Leave out'}</Button> },
  ];

  if (!whole) return <Page title="Import a statement"><Empty icon={Upload} title="This needs every unit">A bank account belongs to the whole company, so only people who see every unit can import a statement.</Empty></Page>;

  return (
    <Page title="Import a statement" lead="Bring in a bank or Paystack file. It is checked before anything is saved, and nothing is posted to your books.">
      <ol className="ob-steps">{STEPS.map((label, i) => <li key={label} className={i === step ? 'is-on' : i < step || done ? 'is-done' : ''} aria-current={i === step ? 'step' : undefined}><span>{i < step || done ? <Check size={13} aria-hidden /> : i + 1}</span>{label}</li>)}</ol>
      <Problem problem={form.problem} />
      {form.problem?.data.difference !== undefined && form.problem.data.difference !== null && <Notice tone="warn">They are {money(Math.abs(form.problem.data.difference), currency)} apart.</Notice>}
      <AnimatePresence mode="wait">
        <motion.div key={done ? 'done' : step} inherit={false} className="ob-column" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22 }}>
          {done ? (
            <Panel title="Imported" note={done.fileName}>
              <Stats><Stat label="New lines" value={String(done.saved)} /><Stat label="Already here" value={String(done.repeated)} /><Stat label="Could not be read" value={String(done.rejected)} /></Stats>
              <div className="ob-actions" style={{ marginTop: '1rem' }}><LinkButton tone="ink" to={to(`finance/reconciliation?account=${done.accountId}`)}>Match these lines</LinkButton><Button onClick={restart}>Import another</Button></div>
            </Panel>
          ) : importId && !file ? (
            <Panel><Waiting of={page} />{page.error && <p><Button onClick={restart}>Choose a file again</Button></p>}</Panel>
          ) : !file ? (
            <Panel>
              <div className="ob-form"><Field label="Which account is it for?" wide error={form.errorOf('accountId')}><Select value={accountId} onChange={(e) => setPicked(e.target.value)}>{banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field></div>
              <button type="button" disabled={form.busy} className={`ob-drop ${dragging ? 'is-over' : ''}`} onClick={() => picker.current?.click()} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); void upload(e.dataTransfer.files[0]); }}>
                <Upload size={22} aria-hidden /><strong>{form.busy ? 'Reading the file' : 'Drop a CSV here, or choose one'}</strong><span>Up to 10 MB and 20,000 lines. Dates are read day first.</span>
              </button>
              <input ref={picker} type="file" accept=".csv,text/csv" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
              {SAMPLE && <p><Button size="sm" tone="quiet" icon={FileSpreadsheet} disabled={form.busy} onClick={() => void upload(sampleFile())}>Try it with a sample file</Button></p>}
            </Panel>
          ) : step === 1 ? (
            <Panel title="Which column is which?" note={file.fileName}>
              <div className="ob-form">
                {COLUMNS.map((f) => (
                  <Field key={f.id} label={f.label}>
                    <Select value={mapping[f.id] ?? ''} onChange={(e) => setMapping({ ...mapping, [f.id]: e.target.value || undefined })}><option value="">Not in this file</option>{file.columns.map((name, i) => <option key={`${name}-${i}`} value={name}>{name || `Column ${i + 1}`}</option>)}</Select>
                  </Field>
                ))}
              </div>
              <p className="ob-muted">Choose the date, and either one amount column or both money out and money in. We remember it for this account.</p>
              <div className="ob-actions" style={{ marginTop: '1rem' }}><Button onClick={remap ? () => setRemap(false) : restart}>Back</Button><Button tone="ink" disabled={form.busy} onClick={() => void saveColumns()}>Check the lines</Button></div>
            </Panel>
          ) : (
            <>
              <Stats><Stat label="Ready" value={String(good.length)} note={`${money(good.reduce((n, r) => n + (r.amount ?? 0), 0), currency)} together`} /><Stat label="Already imported" value={String(file.counts.repeated)} note="Skipped, so nothing doubles" /><Stat label="Cannot be read" value={String(file.counts.rejected)} note="Fix these in the file and import it again" /></Stats>
              <DataTable label="Lines in this file" rows={file.rows} columns={columns} rowId={(r) => String(r.line)} pageSize={15} />
              <Panel title="Check it against the paper" note="Optional. Type the balances printed on the statement, and we check that every line is there.">
                <div className="ob-form">
                  <Field label="First balance" error={form.errorOf('openingBalance')}><Input inputMode="decimal" value={balance.opening} onChange={(e) => setBalance({ ...balance, opening: e.target.value })} /></Field>
                  <Field label="Last balance" error={form.errorOf('closingBalance')}><Input inputMode="decimal" value={balance.closing} onChange={(e) => setBalance({ ...balance, closing: e.target.value })} /></Field>
                </div>
                <div className="ob-actions" style={{ marginTop: '1rem' }}><Button onClick={() => setRemap(true)}>Change the columns</Button><Button tone="quiet" onClick={restart}>Choose another file</Button><Button tone="ink" disabled={!good.length || form.busy} onClick={() => void confirm()}>Import {plural(good.length, 'line')}</Button></div>
              </Panel>
            </>
          )}
        </motion.div>
      </AnimatePresence>
      <Panel title="Earlier imports">
        <Waiting of={earlier}>
          {earlier.data?.length ? (
            <RowList>
              {earlier.data.filter((i) => i.id !== importId || done).map((i) => (
                <Row
                  key={i.id}
                  lead={<FileSpreadsheet size={17} aria-hidden />}
                  title={i.fileName}
                  detail={`${account(i.accountId)?.name ?? 'Account'}, ${dateTime(i.createdAt)}, by ${personName(i.createdBy)}`}
                  end={i.status === 'read' ? <Button size="sm" onClick={() => { setDone(null); setImportId(i.id); }}>Go on</Button> : <span className="ob-muted">{i.saved} new, {i.repeated} already here, {i.rejected} not read</span>}
                  to={i.status === 'saved' ? to(`finance/reconciliation?account=${i.accountId}`) : undefined}
                />
              ))}
            </RowList>
          ) : <p className="ob-muted">None yet.</p>}
        </Waiting>
      </Panel>
    </Page>
  );
};

export default Import;
