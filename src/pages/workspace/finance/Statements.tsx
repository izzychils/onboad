import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Download } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import type { AccountType } from '../../../types/workspace';
import { toCsv } from '../../../lib/csv';
import { allocateShared, balanceSheet, balances, cashFlow, invoiceState, profitAndLoss, type LedgerLine } from '../../../lib/finance';
import { day, download, money, percent, plural, quarterEnd, quarterLabel, quarterMonths, quarterOf, shiftQuarter, today } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Button, Notice, Page, Panel, Row, RowList, Segmented, useParam } from '../../../components/ui/kit';
import { Columns } from '../../../components/ui/charts';
import { Drawer } from '../../../components/ui/overlay';

const Statements: React.FC = () => {
  const { view, can, ledger, cashLedger, filters, inUnit, paid, personName, unit } = useWorkspace();
  const { to } = useOrgPath();
  const [tab, setTab] = useParam('tab', 'profit');
  const [basis, setBasis] = useParam('basis', 'accrual');
  const [drill, setDrill] = useState<{ title: string; lines: LedgerLine[] } | null>(null);
  const quarter = filters.quarter;
  const last = shiftQuarter(quarter, -1);
  const book = basis === 'cash' ? cashLedger : ledger;
  const inQ = (q: string) => (l: LedgerLine) => quarterOf(l.date) === q && inUnit(l.unitId);
  const [now, before] = [profitAndLoss(book, view.accounts, inQ(quarter)), profitAndLoss(book, view.accounts, inQ(last))];
  const [nowBy, beforeBy] = [balances(book, view.accounts, inQ(quarter)), balances(book, view.accounts, inQ(last))];
  const asOf = quarterEnd(quarter) < today() ? quarterEnd(quarter) : today();
  const sheet = balanceSheet(ledger, view.accounts, asOf);
  const flow = cashFlow(view, ledger, inQ(quarter));
  const openLines = (title: string, accountId: string, keep: (l: LedgerLine) => boolean, from = book) => setDrill({ title, lines: from.filter((l) => l.accountId === accountId && keep(l)).sort((a, b) => b.date.localeCompare(a.date)) });
  const name = (id: string) => view.accounts.find((a) => a.id === id)?.name ?? id;

  const section = (type: AccountType) => view.accounts.filter((a) => a.type === type && (nowBy.get(a.id) || beforeBy.get(a.id)));
  const amount = (value: number) => <td className={value < 0 ? 'is-loss' : ''}>{value < 0 ? '-' : ''}{money(Math.abs(value))}</td>;
  const rows = (type: AccountType) => section(type).map((a) => <tr key={a.id}><th scope="row"><button type="button" className="ob-link" onClick={() => openLines(`${a.name}, ${quarterLabel(quarter)}`, a.id, inQ(quarter))}>{a.name}</button></th>{amount(nowBy.get(a.id) ?? 0)}{amount(beforeBy.get(a.id) ?? 0)}</tr>);
  const total = (label: string, a: number, b: number, extra?: string) => <tr className="is-total"><th scope="row">{label}{extra && <small>{extra}</small>}</th>{amount(a)}{amount(b)}</tr>;
  const heading = (label: string) => <tr className="is-head"><th scope="row" colSpan={3}>{label}</th></tr>;

  const opening = balances(ledger, view.accounts, (l) => l.date < `${quarterMonths(quarter)[0]}-01` || l.source === 'Opening balance');
  const closing = balances(ledger, view.accounts, (l) => l.date <= asOf);
  const cash = (map: Map<string, number>) => view.accounts.filter((a) => a.isBank).reduce((n, a) => n + (map.get(a.id) ?? 0), 0);

  // Trial balance: every account as a debit or a credit, which must come out equal.
  const trial = view.accounts.map((a) => {
    const net = ledger.filter((l) => l.accountId === a.id && l.date <= asOf).reduce((n, l) => n + l.debit - l.credit, 0);
    return { a, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 };
  }).filter((r) => r.debit || r.credit);
  const [debits, credits] = [trial.reduce((n, r) => n + r.debit, 0), trial.reduce((n, r) => n + r.credit, 0)];

  const sharedCost = profitAndLoss(book, view.accounts, (l) => quarterOf(l.date) === quarter && l.unitId === view.org.sharedUnitId);
  const share = allocateShared(view, sharedCost.expenses + sharedCost.directCosts - sharedCost.revenue);

  const drillColumns: Column<LedgerLine>[] = [
    { id: 'date', label: 'Date', cell: (l) => day(l.date), sort: (l) => l.date },
    { id: 'memo', label: 'What', cell: (l) => {
      const link = l.source === 'Transaction' ? `finance/transactions?open=${l.sourceId}` : l.source === 'Invoice' || l.source === 'Credit note' || l.source === 'Revenue recognition' ? `finance/invoices/${l.sourceId}` : '';
      return <span className="ob-cell-two">{link ? <Link className="ob-link" to={to(link)}>{l.memo}</Link> : l.memo}<small>{l.source}, {unit(l.unitId)?.name}</small></span>;
    } },
    { id: 'in', label: 'Debit', align: 'end', cell: (l) => (l.debit ? money(l.debit) : ''), sort: (l) => l.debit },
    { id: 'out', label: 'Credit', align: 'end', cell: (l) => (l.credit ? money(l.credit) : ''), sort: (l) => l.credit },
  ];

  const n = (value: number) => value / 100;
  const packs: Array<{ id: string; title: string; note: string; rows: () => Array<Array<string | number>> }> = [
    { id: 'general-ledger', title: 'General ledger', note: 'Every debit and credit in the quarter', rows: () => [['Entry', 'Date', 'Source', 'Memo', 'Account', 'Unit', 'Debit', 'Credit'], ...ledger.filter(inQ(quarter)).map((l) => [l.entryId, l.date, l.source, l.memo, name(l.accountId), unit(l.unitId)?.name ?? '', n(l.debit), n(l.credit)])] },
    { id: 'trial-balance', title: 'Trial balance', note: `As of ${day(asOf)}`, rows: () => [['Code', 'Account', 'Debit', 'Credit'], ...trial.map((r) => [r.a.code, r.a.name, n(r.debit), n(r.credit)]), ['', 'Total', n(debits), n(credits)]] },
    { id: 'transactions', title: 'Transactions with approvals', note: 'Who recorded, who approved, proof and reasons', rows: () => [['Ref', 'Date', 'Status', 'Kind', 'Who', 'Memo', 'Amount', 'Currency', 'Recorded by', 'Approved by', 'Proof', 'Reason'], ...view.transactions.filter((t) => quarterOf(t.postingDate) === quarter).map((t) => [t.ref, t.postingDate, t.status, t.kind, t.counterparty, t.memo, n(t.amount), t.currency, personName(t.createdBy), t.approvedBy ? personName(t.approvedBy) : '', t.evidence.join('; '), t.reason ?? ''])] },
    { id: 'invoices', title: 'Invoices and what is owed', note: 'With credit notes and voids', rows: () => [['Number', 'Customer', 'Date', 'Due', 'Status', 'Total', 'Paid', 'Credited', 'Owed'], ...view.invoices.map((i) => { const s = invoiceState(i, paid); return [i.number, view.customers.find((c) => c.id === i.customerId)?.name ?? '', i.issueDate, i.dueDate, s.status, n(s.total), n(s.received), n(s.credited), n(s.outstanding)]; })] },
    { id: 'bank-matching', title: 'Bank matching', note: 'Each bank line and what it matches', rows: () => [['Account', 'Date', 'Narration', 'Reference', 'Amount', 'Status', 'Matched to', 'Reason'], ...view.bankRows.filter((r) => quarterOf(r.date) === quarter).map((r) => [name(r.accountId), r.date, r.narration, r.reference, n(r.amount), r.status, r.payrollRunId ? 'Payroll' : r.txIds.map((id) => view.transactions.find((t) => t.id === id)?.ref ?? '').join('; '), r.reason ?? ''])] },
    ...(can('audit.view') ? [{ id: 'audit-trail', title: 'Audit trail', note: 'Every change and who made it', rows: () => [['When', 'Who', 'Action', 'Object'], ...view.audit.map((e) => [e.at, personName(e.by), e.action, e.object])] }] : []),
  ];
  const get = (p: (typeof packs)[number]) => download(`${p.id}-${quarter}.csv`, toCsv(p.rows()));

  return (
    <Page title="Statements" lead={tab === 'balance' || tab === 'trial' ? `The whole company as of ${day(asOf)}.` : `${quarterLabel(quarter)}, compared with ${quarterLabel(last)}. Click a line to see what makes it up.`}>
      <div className="ob-toolbar">
        <Segmented label="Statement" value={tab} onChange={setTab} options={[{ id: 'profit', label: 'Profit and loss' }, { id: 'balance', label: 'Balance sheet' }, { id: 'cash', label: 'Cash flow' }, { id: 'trial', label: 'Trial balance' }, { id: 'pack', label: 'Audit pack' }]} />
        {tab === 'profit' && <Segmented label="Basis" value={basis} onChange={setBasis} options={[{ id: 'accrual', label: 'When earned' }, { id: 'cash', label: 'When paid' }]} />}
      </div>

      {tab === 'profit' && (
        <>
          <Panel title="Profit and loss" note={basis === 'cash' ? 'Counts money on the day it moved' : 'Counts income when it is earned and costs when they are owed'}>
            <div className="ob-sheet-scroll">
              <table className="ob-sheet">
                <thead><tr><th scope="col">Naira</th><th scope="col">{quarterLabel(quarter)}</th><th scope="col">{quarterLabel(last)}</th></tr></thead>
                <tbody>
                  {heading('Revenue')}{rows('revenue')}{total('Total revenue', now.revenue, before.revenue)}
                  {heading('Direct costs')}{rows('direct_cost')}{total('Gross profit', now.grossProfit, before.grossProfit, `${percent(now.grossMargin)} margin`)}
                  {heading('Operating expenses')}{rows('expense')}{total('Operating profit', now.operatingProfit, before.operatingProfit, `${percent(now.operatingMargin)} margin`)}
                  {section('other_income').length > 0 && <>{heading('Grants and other income')}{rows('other_income')}</>}
                  {total('Net profit', now.netProfit, before.netProfit)}
                </tbody>
              </table>
            </div>
            <p className="ob-muted" style={{ marginTop: '0.9rem' }}>Loans, capital, transfers between accounts and money held for others are not income, so they are not here.</p>
          </Panel>
          {filters.unitId === 'all' && (
            <Panel title="By product, after shared costs" note={`Shared costs split by ${view.org.allocationBasis.toLowerCase()}`}>
              <Columns
                title="Operating profit by product before and after shared costs"
                format={money}
                axis={(v) => `${Math.round(v / 100000)}k`}
                labels={view.org.allocation.map((a) => unit(a.unitId)?.name ?? '')}
                series={[
                  { id: 'own', label: 'Own profit', color: 'var(--series-ink)', values: view.org.allocation.map((a) => profitAndLoss(book, view.accounts, (l) => quarterOf(l.date) === quarter && l.unitId === a.unitId).operatingProfit) },
                  { id: 'after', label: 'After shared costs', color: 'var(--series-amber)', values: view.org.allocation.map((a) => profitAndLoss(book, view.accounts, (l) => quarterOf(l.date) === quarter && l.unitId === a.unitId).operatingProfit - (share.get(a.unitId) ?? 0)) },
                ]}
              />
            </Panel>
          )}
        </>
      )}

      {tab === 'balance' && (
        <div className="ob-half">
          <Panel title="What we have">
            <table className="ob-sheet"><tbody>{sheet.assets.map((r) => <tr key={r.account.id}><th scope="row"><button type="button" className="ob-link" onClick={() => openLines(r.account.name, r.account.id, (l) => l.date <= asOf, ledger)}>{r.account.name}</button></th>{amount(r.amount)}</tr>)}<tr className="is-total"><th scope="row">Total assets</th>{amount(sheet.totalAssets)}</tr></tbody></table>
          </Panel>
          <Panel title="What we owe, and what is ours">
            <table className="ob-sheet">
              <tbody>
                {sheet.liabilities.map((r) => <tr key={r.account.id}><th scope="row"><button type="button" className="ob-link" onClick={() => openLines(r.account.name, r.account.id, (l) => l.date <= asOf, ledger)}>{r.account.name}</button></th>{amount(r.amount)}</tr>)}
                <tr className="is-total"><th scope="row">Total owed</th>{amount(sheet.totalLiabilities)}</tr>
                {sheet.equity.map((r) => <tr key={r.account.id}><th scope="row">{r.account.name}</th>{amount(r.amount)}</tr>)}
                <tr><th scope="row">Profit kept in the business</th>{amount(sheet.earnings)}</tr>
                <tr className="is-total"><th scope="row">Owners' share</th>{amount(sheet.totalEquity)}</tr>
              </tbody>
            </table>
          </Panel>
          <div className="ob-full"><Notice tone={sheet.totalAssets === sheet.totalLiabilities + sheet.totalEquity ? 'good' : 'warn'}>{sheet.totalAssets === sheet.totalLiabilities + sheet.totalEquity ? 'Both sides agree to the kobo.' : `The two sides are ${money(Math.abs(sheet.totalAssets - sheet.totalLiabilities - sheet.totalEquity))} apart.`}{filters.unitId !== 'all' && ' A balance sheet covers the whole company, so the unit filter does not change it.'}</Notice></div>
        </div>
      )}

      {tab === 'cash' && (
        <Panel title="Where cash came from and went" note="In and out are shown apart, never netted">
          <div className="ob-sheet-scroll">
            <table className="ob-sheet">
              <thead><tr><th scope="col">Naira</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Difference</th></tr></thead>
              <tbody>
                {flow.map((r) => <tr key={r.label}><th scope="row">{r.label}</th><td>{money(r.in)}</td><td>{money(r.out)}</td>{amount(r.in - r.out)}</tr>)}
                <tr className="is-total"><th scope="row">Total</th><td>{money(flow.reduce((a, r) => a + r.in, 0))}</td><td>{money(flow.reduce((a, r) => a + r.out, 0))}</td>{amount(flow.reduce((a, r) => a + r.in - r.out, 0))}</tr>
                {filters.unitId === 'all' && <><tr><th scope="row">Cash at the start</th><td /><td />{amount(cash(opening))}</tr><tr className="is-total"><th scope="row">Cash on {day(asOf)}</th><td /><td />{amount(cash(closing))}</tr></>}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === 'trial' && (
        <Panel title="Trial balance" note={debits === credits ? 'Debits and credits are equal' : 'Debits and credits do not match'}>
          <div className="ob-sheet-scroll">
            <table className="ob-sheet">
              <thead><tr><th scope="col">Account</th><th scope="col">Debit</th><th scope="col">Credit</th></tr></thead>
              <tbody>{trial.map((r) => <tr key={r.a.id}><th scope="row"><button type="button" className="ob-link" onClick={() => openLines(r.a.name, r.a.id, (l) => l.date <= asOf, ledger)}>{r.a.code} {r.a.name}</button></th><td>{r.debit ? money(r.debit) : ''}</td><td>{r.credit ? money(r.credit) : ''}</td></tr>)}<tr className="is-total"><th scope="row">Total</th><td>{money(debits)}</td><td>{money(credits)}</td></tr></tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === 'pack' && (
        <Panel title={`Audit pack for ${quarterLabel(quarter)}`} note="Plain CSV files that open in Excel or any accounting tool" action={can('export') && <Button size="sm" tone="ink" icon={Archive} onClick={() => packs.forEach((p, i) => window.setTimeout(() => get(p), i * 250))}>Download all {packs.length}</Button>}>
          <RowList>{packs.map((p) => <Row key={p.id} title={p.title} detail={`${p.note}, ${plural(p.rows().length - 1, 'row')}`} end={can('export') && <Button size="sm" icon={Download} aria-label={`Download ${p.title}`} onClick={() => get(p)}>CSV</Button>} />)}</RowList>
          <p className="ob-muted" style={{ marginTop: '1rem' }}>Payroll appears as one total for each unit. Individual pay is never in these files.</p>
        </Panel>
      )}

      <Drawer open={drill !== null} onClose={() => setDrill(null)} title={drill?.title ?? ''} note={drill ? plural(drill.lines.length, 'ledger line') : ''} wide>
        {drill && <DataTable label={drill.title} rows={drill.lines} columns={drillColumns} rowId={(l) => `${l.entryId}-${l.debit}-${l.credit}-${l.unitId}-${l.activityId ?? ''}-${l.memo}`} pageSize={12} />}
      </Drawer>
    </Page>
  );
};

export default Statements;
