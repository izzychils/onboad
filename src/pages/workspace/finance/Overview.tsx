import React from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { query } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { Budget, Overview as Report, ProfitAndLoss, Receivables, RecurringPage } from '../../../types/api';
import { dayShort, money, moneyShort, monthShort, percent, plural, quarterLabel, relativeDay } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { LateBars } from '../../../components/finance/Lines';
import { Waiting } from '../../../components/ui/forms';
import { LinkButton, Notice, Page, Panel, Row, RowList, Stat, Stats, UnitTag } from '../../../components/ui/kit';
import { Bars, Columns, Parts } from '../../../components/ui/charts';

const change = (now: number, before: number) => (before > 0 ? (now - before) / before : null);
const usedOf = (b: Budget) => (b.totals.approved ? ((b.totals.spent + b.totals.committed) / b.totals.approved) * 100 : 0);

const Overview: React.FC = () => {
  const { at, company, can, filters, unitFilter } = useWorkspace();
  const { to } = useOrgPath();
  const { quarter } = filters;
  const pick = query({ quarter, unit: unitFilter });
  const page = useApi<Report>(at(`/reports/overview${pick}`), { keep: true });
  const profit = useApi<ProfitAndLoss>(can('reports.finance') ? at(`/reports/profit-and-loss${pick}`) : null, { keep: true }).data;
  const late = useApi<Receivables>(!unitFilter && (can('reports.finance') || can('invoice.view')) ? at('/reports/receivables') : null).data;
  const budgets = useApi<Budget[]>(can('budget.view') ? at(`/budgets${query({ period: quarter, unit: unitFilter })}`) : null).data?.filter((b) => b.status !== 'draft');
  const recurring = useApi<RecurringPage>(can('budget.view') ? at('/recurring') : null).data?.recurring.filter((r) => r.active && (!unitFilter || r.unitId === unitFilter));

  const data = page.data;
  const costsOf = (f: Report['totals']) => f.directCosts + f.expenses;
  const cost = (profit?.rows ?? []).filter((r) => (r.type === 'expense' || r.type === 'direct_cost') && r.amount > 0).sort((a, b) => b.amount - a.amount);
  const shared = company.sharedUnitId ?? null;
  const products = (profit?.byUnit ?? []).filter((u) => u.unitId !== shared);
  const split = products.some((u) => u.afterSharedCosts !== null);

  return (
    <Page
      title="Finance"
      lead={data && `${quarterLabel(quarter)} so far, compared with ${quarterLabel(data.comparedWith)}. Built from posted transactions, issued invoices and approved pay.`}
      aside={can('reports.finance') && <LinkButton to={to('finance/reports')}>Open statements</LinkButton>}
    >
      <Waiting of={page} rows={6}>
        {data && (
          <>
            <Stats>
              <Stat label="Revenue" value={moneyShort(data.totals.revenue)} delta={change(data.totals.revenue, data.before.revenue)} note={`${moneyShort(data.before.revenue)} last quarter`} />
              <Stat label="Total costs" value={moneyShort(costsOf(data.totals))} delta={change(costsOf(data.totals), costsOf(data.before))} goodWhen="down" note={`${moneyShort(costsOf(data.before))} last quarter`} />
              <Stat label="Operating profit" value={moneyShort(data.totals.operatingProfit)} note={data.totals.operatingMargin === null ? 'No revenue, so no margin' : `${percent(data.totals.operatingMargin)} margin`} />
              <Stat label="Customers owe us" value={moneyShort(data.customersOwe)} note={data.unfinished ? `${plural(data.unfinished, 'transaction')} not finished` : 'Every transaction is finished'} to={can('invoice.view') ? to('finance/invoices?status=Unpaid') : undefined} />
            </Stats>
            <div className="ob-split">
              <Panel title="Revenue against costs" note="By month, six months">
                <Columns
                  title="Revenue and costs by month"
                  labels={data.months.map((m) => monthShort(m.month.slice(0, 7)))}
                  format={money}
                  axis={moneyShort}
                  height={250}
                  series={[
                    { id: 'revenue', label: 'Revenue', color: 'var(--series-ink)', values: data.months.map((m) => m.revenue) },
                    { id: 'costs', label: 'Costs', color: 'var(--series-amber)', values: data.months.map((m) => m.costs) },
                  ]}
                />
              </Panel>
              {data.banks ? (
                <Panel title="In the bank" note={data.cash !== null ? `${money(data.cash)} together, in naira` : undefined} action={can('ledger.view') && <Link className="ob-link" to={to('finance/reconciliation')}>{data.unmatchedBankLines ? `${plural(data.unmatchedBankLines, 'line')} to match` : 'Match'}</Link>}>
                  <RowList>
                    {data.banks.map((b) => <Row key={b.accountId} title={b.name} detail={b.currency === 'NGN' ? undefined : `${money(b.balanceInNaira)} in the books`} to={can('ledger.view') ? to(`finance/transactions?account=${b.accountId}`) : undefined} end={<strong className="ob-num">{money(b.balance, b.currency)}</strong>} />)}
                  </RowList>
                  {(data.heldForOthers ?? 0) > 0 && <p className="ob-muted" style={{ marginTop: '0.9rem' }}>{money(data.heldForOthers ?? 0)} of this belongs to schools and event hosts, so it is not ours to spend.</p>}
                </Panel>
              ) : (
                <Panel title="In the bank"><p className="ob-muted">Bank balances belong to the whole company, so they show only for people who see every unit.</p></Panel>
              )}
            </div>
          </>
        )}
      </Waiting>

      {products.length > 0 && (
        <Panel title="Profit by unit" note={split ? `Shared costs split by ${(company.allocationBasis || 'the shares in Settings').toLowerCase()}` : 'Before shared company costs, which you do not have access to'}>
          <div className="ob-sheet-scroll">
            <table className="ob-sheet">
              <thead><tr><th scope="col">Unit</th><th scope="col">Revenue</th><th scope="col">Direct costs</th><th scope="col">Own expenses</th><th scope="col">Own profit</th>{split && <th scope="col">Shared costs</th>}{split && <th scope="col">After sharing</th>}</tr></thead>
              <tbody>
                {products.map((u) => (
                  <tr key={u.unitId}><th scope="row"><UnitTag id={u.unitId} /></th><td>{money(u.revenue)}</td><td>{money(u.directCosts)}</td><td>{money(u.expenses)}</td><td className={u.netProfit < 0 ? 'is-loss' : ''}>{money(u.netProfit)}<small>{u.operatingMargin === null ? 'No revenue' : `${percent(u.operatingMargin)} margin`}</small></td>{split && <td>{money(u.sharedCosts ?? 0)}</td>}{split && <td className={(u.afterSharedCosts ?? 0) < 0 ? 'is-loss' : ''}>{money(u.afterSharedCosts ?? 0)}</td>}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <div className="ob-half">
        {profit && (
          <Panel title="Where the money goes" note={`${moneyShort(costsOf(profit.totals))} of costs this quarter`}>
            <Parts
              format={money}
              rows={[
                ...cost.slice(0, 4).map((c, i) => ({ id: c.accountId, label: c.name, value: c.amount, color: `var(--series-${i + 1})` })),
                { id: 'rest', label: 'Everything else', value: cost.slice(4).reduce((n, c) => n + c.amount, 0), color: 'var(--series-rest)' },
              ]}
            />
          </Panel>
        )}
        {late && <Panel title="How late customers are" note="In naira" action={can('invoice.view') && <Link className="ob-link" to={to('finance/invoices?status=Overdue')}>See overdue</Link>}><LateBars of={late} /></Panel>}
        {budgets && (
          <Panel title="Budgets" note="Spent and promised" action={<Link className="ob-link" to={to('finance/budgets')}>Open budgets</Link>}>
            {budgets.length ? <Bars format={(v) => `${Math.round(v)}%`} max={Math.max(100, ...budgets.map(usedOf))} rows={budgets.map((b) => ({ id: b.id, label: b.name, value: usedOf(b), note: b.totals.left >= 0 ? `${money(b.totals.left)} left` : `${money(-b.totals.left)} over`, color: usedOf(b) > 100 ? 'var(--series-amber)' : 'var(--series-ink)' }))} /> : <p className="ob-muted">No budgets for this quarter.</p>}
          </Panel>
        )}
        {recurring && (
          <Panel title="Coming up" note="Regular payments, with the last day to cancel">
            {recurring.length ? <RowList>{recurring.slice(0, 5).map((r) => <Row key={r.id} title={r.vendor} detail={r.cancelBy ? `${r.cadence}, cancel by ${dayShort(r.cancelBy)}` : r.cadence} to={to('finance/expenses?tab=recurring')} end={<><span className="ob-due">{relativeDay(r.nextDue)}</span><span className="ob-num">{money(r.amount, r.currency)}</span></>} />)}</RowList> : <p className="ob-muted">No regular payments yet.</p>}
          </Panel>
        )}
      </div>
      <Notice><Lock size={13} aria-hidden /> Onboad records money in this phase. It does not collect card payments, send transfers or pay staff.</Notice>
    </Page>
  );
};

export default Overview;
