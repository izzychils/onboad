import React from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { ACC, AGING_BUCKETS, agingOf, allocateShared, invoiceState, profitAndLoss } from '../../../lib/finance';
import { dayShort, money, moneyShort, monthShort, percent, plural, quarterLabel, quarterMonths, quarterOf, relativeDay, shiftQuarter } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { LinkButton, Notice, Page, Panel, Row, RowList, Stat, Stats, UnitTag } from '../../../components/ui/kit';
import { Bars, Columns, Parts } from '../../../components/ui/charts';

const change = (now: number, before: number) => (before > 0 ? (now - before) / before : null);

const Overview: React.FC = () => {
  const { view, can, ledger, filters, inUnit, bankOf, budgetOf, paid } = useWorkspace();
  const { to } = useOrgPath();
  const quarter = filters.quarter;
  const last = shiftQuarter(quarter, -1);
  const at = (q: string) => profitAndLoss(ledger, view.accounts, (l) => quarterOf(l.date) === q && inUnit(l.unitId));
  const [now, before] = [at(quarter), at(last)];
  const months = [...quarterMonths(last), ...quarterMonths(quarter)];
  const byMonth = months.map((m) => profitAndLoss(ledger, view.accounts, (l) => l.date.startsWith(m) && inUnit(l.unitId)));

  // Shared costs are spread over the products with the split agreed in Settings.
  const shared = view.org.sharedUnitId;
  const costOf = (unitId: string) => profitAndLoss(ledger, view.accounts, (l) => quarterOf(l.date) === quarter && l.unitId === unitId);
  const sharedSeen = view.units.some((u) => u.id === shared);
  const sharedCost = sharedSeen ? costOf(shared) : null;
  const share = sharedCost ? allocateShared(view, sharedCost.expenses + sharedCost.directCosts - sharedCost.revenue) : new Map<string, number>();
  const products = view.units.filter((u) => u.id !== shared && inUnit(u.id)).map((u) => {
    const p = costOf(u.id);
    const allocated = share.get(u.id) ?? 0;
    return { unit: u, p, allocated, after: p.operatingProfit - allocated };
  });

  const open = view.invoices.filter((i) => inUnit(i.unitId));
  const aging = agingOf(open, paid);
  const owed = aging.reduce((a, b) => a + b, 0);
  const late = open.filter((i) => invoiceState(i, paid).daysLate > 0);
  const banks = view.accounts.filter((a) => a.isBank);
  const cost = view.accounts
    .filter((a) => a.type === 'expense' || a.type === 'direct_cost')
    .map((a) => ({ a, value: ledger.filter((l) => l.accountId === a.id && quarterOf(l.date) === quarter && inUnit(l.unitId)).reduce((n, l) => n + l.debit - l.credit, 0) }))
    .filter((c) => c.value > 0)
    .sort((x, y) => y.value - x.value);
  const held = ledger.filter((l) => (l.accountId === ACC.held || l.accountId === ACC.payout) && inUnit(l.unitId)).reduce((n, l) => n + l.credit - l.debit, 0);
  const budgets = view.budgets.filter((b) => b.quarter === quarter && inUnit(b.unitId));

  return (
    <Page title="Finance" lead={`${quarterLabel(quarter)} so far, compared with ${quarterLabel(last)}. Built from posted transactions, issued invoices and approved pay.`} aside={can('reports.finance') && <LinkButton to={to('finance/reports')}>Open statements</LinkButton>}>
      <Stats>
        <Stat label="Revenue" value={moneyShort(now.revenue)} delta={change(now.revenue, before.revenue)} note={`${moneyShort(before.revenue)} last quarter`} />
        <Stat label="Total costs" value={moneyShort(now.directCosts + now.expenses)} delta={change(now.directCosts + now.expenses, before.directCosts + before.expenses)} goodWhen="down" note={`${moneyShort(before.directCosts + before.expenses)} last quarter`} />
        <Stat label="Operating profit" value={moneyShort(now.operatingProfit)} note={now.operatingMargin === null ? 'No revenue, so no margin' : `${percent(now.operatingMargin)} margin`} />
        <Stat label="Customers owe us" value={moneyShort(owed)} note={late.length ? `${plural(late.length, 'invoice')} late` : 'Nothing late'} to={to('finance/invoices')} />
      </Stats>
      <div className="ob-split">
        <Panel title="Revenue against costs" note="By month, six months">
          <Columns
            title="Revenue and costs by month"
            labels={months.map(monthShort)}
            format={money}
            axis={moneyShort}
            height={250}
            series={[
              { id: 'revenue', label: 'Revenue', color: 'var(--series-ink)', values: byMonth.map((p) => p.revenue) },
              { id: 'costs', label: 'Costs', color: 'var(--series-amber)', values: byMonth.map((p) => p.directCosts + p.expenses) },
            ]}
          />
        </Panel>
        {can('ledger.view') ? (
          <Panel title="In the bank" action={<Link className="ob-link" to={to('finance/reconciliation')}>Match</Link>}>
            <RowList>
              {banks.map((b) => {
                const row = bankOf(b.id);
                const todo = view.bankRows.filter((r) => r.accountId === b.id && r.status === 'unmatched').length;
                return <Row key={b.id} title={b.name} detail={todo ? `${plural(todo, 'line')} to match` : 'Nothing to match'} end={<strong className="ob-num">{money(row, b.currency)}</strong>} />;
              })}
            </RowList>
            {held > 0 && <p className="ob-muted" style={{ marginTop: '0.9rem' }}>{money(held)} of this belongs to schools and event hosts, so it is not ours to spend.</p>}
          </Panel>
        ) : (
          <Panel title="Where the money goes"><Parts format={money} rows={cost.slice(0, 5).map((c, i) => ({ id: c.a.id, label: c.a.name, value: c.value, color: i < 4 ? `var(--series-${i + 1})` : 'var(--series-rest)' }))} /></Panel>
        )}
      </div>

      <Panel title="Profit by product" note={sharedSeen ? `Shared costs split by ${view.org.allocationBasis.toLowerCase()}` : 'Before shared company costs, which you do not have access to'}>
        <div className="ob-sheet-scroll">
          <table className="ob-sheet">
            <thead><tr><th scope="col">Product</th><th scope="col">Revenue</th><th scope="col">Direct costs</th><th scope="col">Own expenses</th><th scope="col">Own profit</th>{sharedSeen && <th scope="col">Shared costs</th>}{sharedSeen && <th scope="col">After sharing</th>}</tr></thead>
            <tbody>
              {products.map(({ unit, p, allocated, after }) => (
                <tr key={unit.id}><th scope="row"><UnitTag id={unit.id} /></th><td>{money(p.revenue)}</td><td>{money(p.directCosts)}</td><td>{money(p.expenses)}</td><td>{money(p.operatingProfit)}<small>{percent(p.operatingMargin)}</small></td>{sharedSeen && <td>{money(allocated)}</td>}{sharedSeen && <td className={after < 0 ? 'is-loss' : ''}>{money(after)}</td>}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="ob-half">
        {can('ledger.view') && (
          <Panel title="Where the money goes" note={`${moneyShort(now.directCosts + now.expenses)} of costs this quarter`}>
            <Parts
              format={money}
              rows={[
                ...cost.slice(0, 4).map((c, i) => ({ id: c.a.id, label: c.a.name, value: c.value, color: `var(--series-${i + 1})` })),
                { id: 'rest', label: 'Everything else', value: cost.slice(4).reduce((n, c) => n + c.value, 0), color: 'var(--series-rest)' },
              ]}
            />
          </Panel>
        )}
        <Panel title="How late customers are" action={<Link className="ob-link" to={to('finance/invoices?status=Overdue')}>See overdue</Link>}>
          <Bars format={money} rows={AGING_BUCKETS.map((label, i) => ({ id: label, label, value: aging[i], color: i === 0 ? 'var(--series-rest)' : 'var(--series-ink)' }))} />
        </Panel>
        <Panel title="Budgets" action={<Link className="ob-link" to={to('finance/budgets')}>Open budgets</Link>}>
          {budgets.length ? <Bars format={(v) => `${Math.round(v)}%`} max={Math.max(100, ...budgets.map((b) => budgetOf(b).used * 100))} rows={budgets.map((b) => { const p = budgetOf(b); return { id: b.id, label: b.name, value: p.used * 100, note: p.total.remaining >= 0 ? `${money(p.total.remaining)} left` : `${money(-p.total.remaining)} over`, color: p.used > 1 ? 'var(--series-amber)' : 'var(--series-ink)' }; })} /> : <p className="ob-muted">No budgets for this quarter.</p>}
        </Panel>
        <Panel title="Coming up" note="Regular payments, with the last day to cancel">
          <RowList>{[...view.recurring].filter((r) => inUnit(r.unitId)).sort((a, b) => a.nextDue.localeCompare(b.nextDue)).slice(0, 5).map((r) => <Row key={r.id} title={r.vendor} detail={`${r.cadence}, cancel by ${dayShort(r.cancelBy)}`} to={to('finance/expenses?tab=recurring')} end={<><span className="ob-due">{relativeDay(r.nextDue)}</span><span className="ob-num">{money(r.amount, r.currency)}</span></>} />)}</RowList>
        </Panel>
      </div>
      <Notice><Lock size={13} aria-hidden /> Onboad records money in this phase. It does not collect card payments, send transfers or pay staff.</Notice>
    </Page>
  );
};

export default Overview;
