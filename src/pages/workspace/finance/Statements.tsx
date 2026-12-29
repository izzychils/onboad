import React, { useState } from 'react';
import { Download, Lock } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { query } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { AccountType, BalanceSheet, CashFlow, CashPurpose, ProfitAndLoss, SheetRow, TrialBalance } from '../../../types/api';
import { day, money, percent, quarterEnd, quarterLabel, today } from '../../../lib/format';
import { LinesDrawer } from '../../../components/finance/Lines';
import { FileLink } from '../../../components/ui/files';
import { Waiting } from '../../../components/ui/forms';
import { Empty, Notice, Page, Panel, Row, RowList, Segmented, useParam } from '../../../components/ui/kit';
import { Columns } from '../../../components/ui/charts';

interface Drill { title: string; account: string; unit?: string; from?: string; to?: string }
type Open = (drill: Drill) => void;

const amount = (value: number) => <td className={value < 0 ? 'is-loss' : ''}>{money(value)}</td>;
const heading = (label: string) => <tr className="is-head"><th scope="row" colSpan={3}>{label}</th></tr>;

/** The name of a row. It opens the ledger lines behind the figure, for those who may see them. */
const Behind: React.FC<{ drill: Drill | null; onOpen: Open; children: React.ReactNode }> = ({ drill, onOpen, children }) => {
  const { can } = useWorkspace();
  return drill && can('ledger.view') ? <button type="button" className="ob-link" onClick={() => onOpen(drill)}>{children}</button> : <>{children}</>;
};

const SECTIONS: Array<[AccountType, string]> = [['revenue', 'Revenue'], ['direct_cost', 'Direct costs'], ['expense', 'Operating expenses'], ['other_income', 'Grants and other income']];

const Profit: React.FC<{ onOpen: Open }> = ({ onOpen }) => {
  const { at, company, unit, filters, unitFilter } = useWorkspace();
  const [basis, setBasis] = useParam('basis', 'earned');
  const [against, setAgainst] = useParam('against', 'quarter');
  const page = useApi<ProfitAndLoss>(at(`/reports/profit-and-loss${query({ quarter: filters.quarter, unit: unitFilter, basis, against })}`), { keep: true });
  const p = page.data;
  const total = (label: string, now: number, before: number, margin?: number | null) => <tr className="is-total"><th scope="row">{label}{margin !== undefined && <small>{margin === null ? 'No revenue, so no margin' : `${percent(margin)} margin`}</small>}</th>{amount(now)}{amount(before)}</tr>;
  const totals = (type: AccountType) => {
    if (!p) return null;
    if (type === 'revenue') return total('Total revenue', p.totals.revenue, p.before.revenue);
    if (type === 'direct_cost') return total('Gross profit', p.totals.grossProfit, p.before.grossProfit, p.totals.grossMargin);
    if (type === 'expense') return total('Operating profit', p.totals.operatingProfit, p.before.operatingProfit, p.totals.operatingMargin);
    return null;
  };
  const products = (p?.byUnit ?? []).filter((u) => u.unitId !== company.sharedUnitId && u.afterSharedCosts !== null);
  return (
    <>
      <div className="ob-toolbar">
        <Segmented label="Basis" value={basis} onChange={setBasis} options={[{ id: 'earned', label: 'When earned' }, { id: 'paid', label: 'When paid' }]} />
        <Segmented label="Compare with" value={against} onChange={setAgainst} options={[{ id: 'quarter', label: 'Quarter before' }, { id: 'year', label: 'Year before' }]} />
      </div>
      <Waiting of={page} rows={10}>
        {p && (
          <>
            <Panel title="Profit and loss" note={p.basis === 'paid' ? 'Counts money on the day it moved' : 'Counts income when it is earned and costs when they are owed'}>
              <div className="ob-sheet-scroll">
                <table className="ob-sheet">
                  <thead><tr><th scope="col">Naira</th><th scope="col">{quarterLabel(p.quarter)}</th><th scope="col">{quarterLabel(p.comparedWith)}</th></tr></thead>
                  <tbody>
                    {SECTIONS.map(([type, label]) => {
                      const rows = p.rows.filter((r) => r.type === type);
                      if (!rows.length && type === 'other_income') return null;
                      return (
                        <React.Fragment key={type}>
                          {heading(label)}
                          {rows.map((r) => <tr key={r.accountId}><th scope="row"><Behind onOpen={onOpen} drill={p.basis === 'earned' ? { title: `${r.name}, ${quarterLabel(p.quarter)}`, account: r.accountId, unit: unitFilter, from: p.from, to: p.to } : null}>{r.name}</Behind></th>{amount(r.amount)}{amount(r.before)}</tr>)}
                          {totals(type)}
                        </React.Fragment>
                      );
                    })}
                    {total('Net profit', p.totals.netProfit, p.before.netProfit)}
                  </tbody>
                </table>
              </div>
              <p className="ob-muted" style={{ marginTop: '0.9rem' }}>Loans, capital, transfers between accounts and money held for others are not income, so they are not here.</p>
            </Panel>
            {!unitFilter && products.length > 1 && (
              <Panel title="By unit, after shared costs" note={company.allocationBasis ? `Shared costs split by ${company.allocationBasis.toLowerCase()}` : undefined}>
                <Columns
                  title="Net profit by unit before and after shared costs"
                  format={money}
                  axis={(v) => `${Math.round(v / 100000)}k`}
                  labels={products.map((u) => unit(u.unitId)?.name ?? '')}
                  series={[
                    { id: 'own', label: 'Own profit', color: 'var(--series-ink)', values: products.map((u) => u.netProfit) },
                    { id: 'after', label: 'After shared costs', color: 'var(--series-amber)', values: products.map((u) => u.afterSharedCosts ?? 0) },
                  ]}
                />
              </Panel>
            )}
          </>
        )}
      </Waiting>
    </>
  );
};

const Balance: React.FC<{ onOpen: Open }> = ({ onOpen }) => {
  const { at, filters, unitFilter } = useWorkspace();
  const end = quarterEnd(filters.quarter);
  const page = useApi<BalanceSheet>(at(`/reports/balance-sheet${query({ day: end < today() ? end : today() })}`), { keep: true });
  const s = page.data;
  const rows = (list: SheetRow[]) => list.map((r) => <tr key={r.accountId ?? r.name}><th scope="row"><Behind onOpen={onOpen} drill={r.accountId && s ? { title: r.name, account: r.accountId, to: s.day } : null}>{r.name}</Behind></th>{amount(r.amount)}</tr>);
  return (
    <Waiting of={page} rows={10}>
      {s && (
        <div className="ob-half">
          <Panel title="What we have" note={`On ${day(s.day)}`}>
            <table className="ob-sheet"><tbody>{rows(s.assets)}<tr className="is-total"><th scope="row">Total assets</th>{amount(s.totalAssets)}</tr></tbody></table>
          </Panel>
          <Panel title="What we owe, and what is ours" note={`On ${day(s.day)}`}>
            <table className="ob-sheet">
              <tbody>
                {rows(s.liabilities)}
                <tr className="is-total"><th scope="row">Total owed</th>{amount(s.totalLiabilities)}</tr>
                {rows(s.equity)}
                <tr className="is-total"><th scope="row">Owners' share</th>{amount(s.totalEquity)}</tr>
              </tbody>
            </table>
          </Panel>
          <div className="ob-full"><Notice tone={s.balances ? 'good' : 'warn'}>{s.balances ? 'Both sides agree to the kobo.' : `The two sides are ${money(Math.abs(s.totalAssets - s.totalLiabilities - s.totalEquity))} apart. Something is wrong in the books, so please tell support.`}{unitFilter && ' A balance sheet covers the whole company, so the unit filter does not change it.'}</Notice></div>
        </div>
      )}
    </Waiting>
  );
};

const PURPOSE: Array<[CashPurpose, string]> = [['operating', 'Running the business'], ['investing', 'Things we keep, such as equipment'], ['financing', 'Owners and lenders'], ['heldForOthers', 'Money held for others']];

const Cash: React.FC<{ onOpen: Open }> = ({ onOpen }) => {
  const { at, filters, unitFilter } = useWorkspace();
  const page = useApi<CashFlow>(at(`/reports/cash-flow${query({ quarter: filters.quarter })}`), { keep: true });
  const f = page.data;
  const until = f && f.to < today() ? f.to : today();
  return (
    <Waiting of={page} rows={10}>
      {f && (
        <Panel title="Where cash came from and went" note="In and out are shown apart, never netted">
          <div className="ob-sheet-scroll">
            <table className="ob-sheet">
              <thead><tr><th scope="col">Naira</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Difference</th></tr></thead>
              <tbody>
                <tr><th scope="row">Cash at the start</th><td /><td />{amount(f.start)}</tr>
                {f.openingBalances !== 0 && <tr><th scope="row">Balances when your books began</th><td /><td />{amount(f.openingBalances)}</tr>}
                {PURPOSE.map(([purpose, label]) => {
                  const sum = f.purposes[purpose];
                  if (!sum) return null;
                  return (
                    <React.Fragment key={purpose}>
                      <tr className="is-head"><th scope="row" colSpan={4}>{label}</th></tr>
                      {f.rows.filter((r) => r.purpose === purpose).map((r) => <tr key={r.accountId}><th scope="row"><Behind onOpen={onOpen} drill={{ title: `${r.name}, ${quarterLabel(f.quarter)}`, account: r.accountId, from: f.from, to: f.to }}>{r.name}</Behind></th><td>{r.in ? money(r.in) : ''}</td><td>{r.out ? money(r.out) : ''}</td>{amount(r.net)}</tr>)}
                      <tr className="is-total"><th scope="row">Together</th><td>{money(sum.in)}</td><td>{money(sum.out)}</td>{amount(sum.net)}</tr>
                    </React.Fragment>
                  );
                })}
                <tr className="is-total"><th scope="row">Cash on {day(until)}<small>{f.net < 0 ? `${money(-f.net)} less than it came in with` : `${money(f.net)} more than it came in with`}</small></th><td /><td />{amount(f.end)}</tr>
              </tbody>
            </table>
          </div>
          {!f.balances && <Notice tone="warn">These figures do not add up to the bank accounts. Something is wrong in the books, so please tell support.</Notice>}
          {unitFilter && <p className="ob-muted">Bank accounts belong to the whole company, so the unit filter does not change this.</p>}
        </Panel>
      )}
    </Waiting>
  );
};

const Trial: React.FC<{ onOpen: Open }> = ({ onOpen }) => {
  const { at, filters } = useWorkspace();
  const page = useApi<TrialBalance>(at(`/reports/trial-balance${query({ quarter: filters.quarter })}`), { keep: true });
  const t = page.data;
  return (
    <Waiting of={page} rows={10}>
      {t && (
        <Panel title="Trial balance" note={t.debit === t.credit ? `On ${day(t.day)}. Debits and credits are equal` : 'Debits and credits do not match'}>
          <div className="ob-sheet-scroll">
            <table className="ob-sheet">
              <thead><tr><th scope="col">Account</th><th scope="col">Debit</th><th scope="col">Credit</th></tr></thead>
              <tbody>
                {t.rows.map((r) => <tr key={r.accountId}><th scope="row"><Behind onOpen={onOpen} drill={{ title: r.name, account: r.accountId, to: t.day }}>{r.code} {r.name}</Behind></th><td>{r.debit ? money(r.debit) : ''}</td><td>{r.credit ? money(r.credit) : ''}</td></tr>)}
                <tr className="is-total"><th scope="row">Total</th><td>{money(t.debit)}</td><td>{money(t.credit)}</td></tr>
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </Waiting>
  );
};

const FILES: Array<{ id: string; title: string; note: string; whole?: boolean }> = [
  { id: 'ledger', title: 'General ledger', note: 'Every debit and credit in the quarter' },
  { id: 'trial-balance', title: 'Trial balance', note: 'Every account at the end of the quarter', whole: true },
  { id: 'transactions', title: 'Transactions', note: 'Every movement of money, and who recorded and approved it' },
  { id: 'invoices', title: 'Invoices', note: 'What was billed, received and credited, and what is still owed' },
  { id: 'bank', title: 'Bank matching', note: 'Each bank line and what it matches', whole: true },
];

const Downloads: React.FC = () => {
  const { at, can, me, filters } = useWorkspace();
  if (!can('export')) return <Empty icon={Lock} title="Your role cannot download data">Ask an owner or an admin if you need these files.</Empty>;
  return (
    <Panel title={`Files for ${quarterLabel(filters.quarter)}`} note="Plain CSV files that open in Excel or any accounting tool. Every download is kept in the audit trail.">
      <RowList>
        {FILES.filter((f) => !f.whole || me.unitIds === 'all').map((f) => <Row key={f.id} title={f.title} detail={f.note} end={<FileLink size="sm" icon={Download} path={at(`/exports/${f.id}.csv?quarter=${filters.quarter}`)}>CSV</FileLink>} />)}
      </RowList>
      <p className="ob-muted" style={{ marginTop: '1rem' }}>Payroll appears as one total for each unit. Individual pay is never in these files.</p>
    </Panel>
  );
};

const Statements: React.FC = () => {
  const { me, filters } = useWorkspace();
  const [tab, setTab] = useParam('tab', 'profit');
  const [drill, setDrill] = useState<Drill | null>(null);
  const whole = me.unitIds === 'all';
  const tabs = [{ id: 'profit', label: 'Profit and loss' }, ...(whole ? [{ id: 'balance', label: 'Balance sheet' }, { id: 'cash', label: 'Cash flow' }, { id: 'trial', label: 'Trial balance' }] : []), { id: 'files', label: 'Downloads' }];
  const shown = tabs.some((t) => t.id === tab) ? tab : 'profit';
  return (
    <Page title="Statements" lead={shown === 'files' ? 'Everything an accountant or auditor asks for.' : `${quarterLabel(filters.quarter)}. Click a line to see what makes it up.`}>
      <Segmented label="Statement" value={shown} onChange={setTab} options={tabs} />
      {shown === 'profit' && <Profit onOpen={setDrill} />}
      {shown === 'balance' && <Balance onOpen={setDrill} />}
      {shown === 'cash' && <Cash onOpen={setDrill} />}
      {shown === 'trial' && <Trial onOpen={setDrill} />}
      {shown === 'files' && <Downloads />}
      <LinesDrawer title={drill?.title ?? ''} account={drill?.account ?? ''} unit={drill?.unit} from={drill?.from} to={drill?.to} onClose={() => setDrill(null)} />
    </Page>
  );
};

export default Statements;
