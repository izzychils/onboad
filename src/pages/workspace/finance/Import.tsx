import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, FileSpreadsheet, Upload } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import { IMPORT_FIELDS, guessMapping, parseCsv, readRows, type ImportField, type Mapping, type ParsedRow } from '../../../lib/csv';
import { addDays, dateTime, day, money, parseMoney, plural, today, uid } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Badge, Button, Field, Input, LinkButton, Notice, Page, Panel, Row, RowList, Select, Stat, Stats } from '../../../components/ui/kit';

const STEPS = ['Choose a file', 'Match the columns', 'Check and import'];

/** A small statement in the shape Nigerian banks export, with one bad row and one repeat. */
const sampleFile = () => {
  const d = (back: number) => addDays(today(), -back).split('-').reverse().join('/');
  return [
    'Trans Date,Narration,Debit,Credit,Reference',
    `${d(3)},TRF FROM HARBOUR VIEW COLLEGE,,"150,000.00",FT-SAMPLE-001`,
    `${d(3)},"POS PURCHASE, STATIONERY","12,400.00",,FT-SAMPLE-002`,
    `${d(2)},SMS ALERT CHARGES,520.00,,FT-SAMPLE-003`,
    `${d(2)},SMS ALERT CHARGES,520.00,,FT-SAMPLE-003`,
    '31/02/2026,TRF TO CLOUDBASE,"8,000.00",,FT-SAMPLE-004',
    `${d(1)},TRF FROM ADUNNI KITCHENS,,"344,000.00",FT-SAMPLE-005`,
  ].join('\n');
};

const Import: React.FC = () => {
  const { view, me, act, personName, bankOf } = useWorkspace();
  const { to } = useOrgPath();
  const banks = view.accounts.filter((a) => a.isBank);
  const [step, setStep] = useState(0);
  const [accountId, setAccountId] = useState(banks[0]?.id ?? '');
  const [fileName, setFileName] = useState('');
  const [grid, setGrid] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Mapping>({});
  const [closing, setClosing] = useState('');
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState<{ added: number; duplicates: number; rejected: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const load = (name: string, text: string) => {
    const rows = parseCsv(text);
    if (rows.length < 2) return setProblem('That file has no rows under its header.');
    setProblem('');
    setFileName(name);
    setGrid(rows);
    setMapping(guessMapping(rows[0]));
    setDone(null);
    setStep(1);
  };
  const pick = async (file?: File) => {
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) return setProblem('Choose a CSV file. In Excel, use Save as, then CSV.');
    if (file.size > 2 * 1024 * 1024) return setProblem('Keep the file under 2 MB. Split a long statement by month.');
    load(file.name, await file.text());
  };

  const account = banks.find((b) => b.id === accountId);
  const known = useMemo(() => new Set(view.bankRows.filter((r) => r.accountId === accountId).map((r) => r.fingerprint)), [view.bankRows, accountId]);
  const parsed = useMemo(() => (grid.length ? readRows(grid.slice(1), mapping, accountId, known) : []), [grid, mapping, accountId, known]);
  const good = parsed.filter((r) => !r.error && !r.duplicate);
  const duplicates = parsed.filter((r) => r.duplicate).length;
  const rejected = parsed.filter((r) => r.error).length;
  const net = good.reduce((n, r) => n + r.amount, 0);
  const hasAmount = mapping.amount !== undefined || mapping.debit !== undefined || mapping.credit !== undefined;
  const mapped = mapping.date !== undefined && mapping.narration !== undefined && hasAmount;

  const save = () => {
    const ok = act('Imported a bank statement', `${fileName}, ${plural(good.length, 'line')}`, (data, context) => {
      if (!context.can('finance.import')) throw new ActionError('Your role cannot import statements.');
      if (good.length === 0) throw new ActionError('There is nothing new in this file.');
      const id = uid('imp');
      const previous = data.bankImports.filter((i) => i.accountId === accountId).sort((a, b) => b.importedAt.localeCompare(a.importedAt))[0];
      const opening = previous?.closingBalance ?? bankOf(accountId);
      return {
        ...data,
        bankImports: [{ id, fileName, accountId, source: accountId === 'a-1020' ? 'Paystack export' : 'Bank CSV', importedAt: context.now, by: me.id, openingBalance: opening, closingBalance: parseMoney(closing) ?? opening + net, added: good.length, duplicates, rejected }, ...data.bankImports],
        bankRows: [...data.bankRows, ...good.map((r, i) => ({ id: `${id}-${i}`, importId: id, accountId, date: r.date, narration: r.narration, amount: r.amount, reference: r.reference, fingerprint: r.fingerprint, status: 'unmatched' as const, txIds: [] }))],
      };
    }, `${plural(good.length, 'line')} imported`);
    if (ok) setDone({ added: good.length, duplicates, rejected });
  };
  const restart = () => { setStep(0); setGrid([]); setFileName(''); setClosing(''); setDone(null); };

  const columns: Column<ParsedRow>[] = [
    { id: 'line', label: 'Row', cell: (r) => r.line, sort: (r) => r.line, minor: true },
    { id: 'date', label: 'Date', cell: (r) => (r.error?.includes('Date') ? r.date || 'Empty' : day(r.date)) },
    { id: 'what', label: 'Narration', cell: (r) => <span className="ob-cell-two">{r.narration}<small>{r.reference}</small></span> },
    { id: 'state', label: 'Result', cell: (r) => (r.error ? <Badge tone="bad">{r.error}</Badge> : r.duplicate ? <Badge>Already imported</Badge> : <Badge tone="good">Ready</Badge>) },
    { id: 'amount', label: 'Amount', align: 'end', cell: (r) => <span className={`ob-num ${r.amount > 0 ? 'ob-in' : ''}`}>{r.amount > 0 ? '+' : ''}{money(r.amount, account?.currency)}</span> },
  ];

  return (
    <Page title="Import a statement" lead="Bring in a bank or Paystack file. It is checked before anything is saved, and nothing is posted to your books.">
      <ol className="ob-steps">{STEPS.map((label, i) => <li key={label} className={i === step ? 'is-on' : i < step || done ? 'is-done' : ''} aria-current={i === step ? 'step' : undefined}><span>{i < step || done ? <Check size={13} aria-hidden /> : i + 1}</span>{label}</li>)}</ol>
      <AnimatePresence mode="wait">
        <motion.div key={done ? 'done' : step} inherit={false} className="ob-column" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22 }}>
          {done ? (
            <Panel title="Imported" note={fileName}>
              <Stats><Stat label="Added" value={String(done.added)} /><Stat label="Already there" value={String(done.duplicates)} /><Stat label="Rejected" value={String(done.rejected)} /></Stats>
              <div className="ob-actions" style={{ marginTop: '1rem' }}><LinkButton tone="ink" to={to(`finance/reconciliation?account=${accountId}`)}>Match these lines</LinkButton><Button onClick={restart}>Import another</Button></div>
            </Panel>
          ) : step === 0 ? (
            <Panel>
              <div className="ob-form"><Field label="Which account is it for?" wide><Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>{banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field></div>
              <button type="button" className={`ob-drop ${dragging ? 'is-over' : ''}`} onClick={() => picker.current?.click()} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); void pick(e.dataTransfer.files[0]); }}>
                <Upload size={22} aria-hidden /><strong>Drop a CSV here, or choose one</strong><span>Up to 2 MB. The file is read in your browser.</span>
              </button>
              <input ref={picker} type="file" accept=".csv,text/csv" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
              {problem && <p className="ob-problem" role="alert">{problem}</p>}
              <p><Button size="sm" tone="quiet" icon={FileSpreadsheet} onClick={() => load('sample-statement.csv', sampleFile())}>Try it with a sample file</Button></p>
            </Panel>
          ) : step === 1 ? (
            <Panel title="Which column is which?" note={`${fileName}, ${plural(grid.length - 1, 'row')}`}>
              <div className="ob-form">
                {IMPORT_FIELDS.map((f) => (
                  <Field key={f.id} label={f.label} hint={mapping[f.id] !== undefined ? `First row: ${grid[1]?.[mapping[f.id] as number] || 'empty'}` : undefined}>
                    <Select value={mapping[f.id] ?? ''} onChange={(e) => setMapping((prev) => { const next = { ...prev }; if (e.target.value === '') delete next[f.id as ImportField]; else next[f.id as ImportField] = Number(e.target.value); return next; })}>
                      <option value="">Not in this file</option>{grid[0].map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                    </Select>
                  </Field>
                ))}
              </div>
              {!mapped && <Notice tone="warn">Choose at least a date, a narration, and an amount (or money in and money out).</Notice>}
              <div className="ob-actions" style={{ marginTop: '1rem' }}><Button onClick={() => setStep(0)}>Back</Button><Button tone="ink" disabled={!mapped} onClick={() => setStep(2)}>Check the rows</Button></div>
            </Panel>
          ) : (
            <>
              <Stats><Stat label="Ready" value={String(good.length)} note={`${money(net, account?.currency)} in total`} /><Stat label="Already imported" value={String(duplicates)} note="Skipped, so nothing doubles" /><Stat label="Rejected" value={String(rejected)} note="Fix these in the file and import it again" /></Stats>
              <DataTable label="Rows in this file" rows={parsed} columns={columns} rowId={(r) => String(r.line)} pageSize={10} />
              <Panel>
                <div className="ob-form"><Field label="Closing balance on the statement" hint="Optional. Without it we add these lines to the last balance."><Input inputMode="decimal" value={closing} onChange={(e) => setClosing(e.target.value)} /></Field></div>
                <div className="ob-actions" style={{ marginTop: '1rem' }}><Button onClick={() => setStep(1)}>Back</Button><Button tone="ink" disabled={!good.length} onClick={save}>Import {plural(good.length, 'line')}</Button></div>
              </Panel>
            </>
          )}
        </motion.div>
      </AnimatePresence>
      <Panel title="Earlier imports">
        <RowList>{view.bankImports.map((i) => <Row key={i.id} lead={<FileSpreadsheet size={17} aria-hidden />} title={i.fileName} detail={`${banks.find((b) => b.id === i.accountId)?.name}, ${dateTime(i.importedAt)}, by ${personName(i.by)}`} end={<span className="ob-muted">{i.added} added, {i.duplicates} skipped, {i.rejected} rejected</span>} to={to(`finance/reconciliation?account=${i.accountId}`)} />)}</RowList>
      </Panel>
    </Page>
  );
};

export default Import;
