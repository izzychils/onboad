import React, { useMemo, useState } from 'react';
import { Download, Plus, Repeat } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import type { Transaction } from '../../../types/workspace';
import { baseAmount } from '../../../lib/actions';
import { toCsv } from '../../../lib/csv';
import { day, download, moneyShort, plural, quarterLabel } from '../../../lib/format';
import { useCreateFlag } from '../../../lib/hooks';
import { TxAmount, TxBadge, TxDrawer, TxForm } from '../../../components/finance/TxParts';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Button, Empty, Page, SearchBox, Segmented, Select, Stat, Stats, useParam } from '../../../components/ui/kit';

const Transactions: React.FC = () => {
  const { view, can, inUnit, inQuarter, filters } = useWorkspace();
  const [open, setOpen] = useParam('open');
  const [state, setState] = useParam('state', 'all');
  const [kind, setKind] = useParam('kind', 'all');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useCreateFlag(can('finance.record'));
  const name = (id?: string) => view.accounts.find((a) => a.id === id)?.name ?? '';
  const purpose = (tx: Transaction) => (tx.kind === 'transfer' ? 'Between accounts' : tx.allocations.length ? view.invoices.find((i) => i.id === tx.allocations[0].invoiceId)?.number ?? 'Invoice' : name(tx.splits[0]?.accountId));

  const scoped = useMemo(
    () => view.transactions.filter((tx) => inQuarter(tx.postingDate) && (filters.currency === 'all' || tx.currency === filters.currency)
      && (filters.unitId === 'all' || tx.splits.some((s) => inUnit(s.unitId)) || tx.allocations.some((a) => inUnit(view.invoices.find((i) => i.id === a.invoiceId)?.unitId ?? '')))),
    [view, inUnit, inQuarter, filters]
  );
  const waiting = scoped.filter((t) => t.status === 'draft' || t.status === 'submitted' || t.status === 'approved' || t.status === 'rejected');
  const shown = scoped
    .filter((t) => state === 'all' || (state === 'waiting' ? waiting.includes(t) : t.status === state))
    .filter((t) => kind === 'all' || t.kind === kind)
    .filter((t) => `${t.ref} ${t.counterparty} ${t.memo} ${t.externalRef} ${t.receiptNo ?? ''} ${purpose(t)}`.toLowerCase().includes(query.trim().toLowerCase()));

  const live = scoped.filter((t) => t.status === 'posted' || t.status === 'reconciled');
  const sum = (want: Transaction['kind']) => live.filter((t) => t.kind === want).reduce((n, t) => n + baseAmount(t), 0);
  const columns: Column<Transaction>[] = [
    { id: 'who', label: 'Who', cell: (t) => <span className="ob-cell-two">{t.counterparty}<small>{t.memo}</small></span>, sort: (t) => t.counterparty },
    { id: 'date', label: 'Date', cell: (t) => day(t.postingDate), sort: (t) => t.postingDate },
    { id: 'for', label: 'Category', cell: purpose, sort: purpose, minor: true },
    { id: 'account', label: 'Account', cell: (t) => name(t.bankAccountId), sort: (t) => name(t.bankAccountId), minor: true },
    { id: 'status', label: 'Status', cell: (t) => <TxBadge tx={t} />, sort: (t) => t.status },
    { id: 'amount', label: 'Amount', cell: (t) => <TxAmount tx={t} />, sort: baseAmount, align: 'end' },
  ];
  const exportCsv = () => download(`transactions-${filters.quarter}.csv`, toCsv([
    ['Ref', 'Posting date', 'Kind', 'Status', 'Who', 'What for', 'Category', 'Account', 'Currency', 'Amount', 'Rate', 'Naira value', 'Bank reference'],
    ...shown.map((t) => [t.ref, t.postingDate, t.kind, t.status, t.counterparty, t.memo, purpose(t), name(t.bankAccountId), t.currency, t.amount / 100, t.fxRate ?? '', baseAmount(t) / 100, t.externalRef]),
  ]));

  return (
    <Page
      title="Transactions"
      lead={`Every movement of money in ${quarterLabel(filters.quarter)}, with who recorded it and why.`}
      aside={<>{can('export') && <Button icon={Download} onClick={exportCsv}>Download CSV</Button>}{can('finance.record') && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>Record</Button>}</>}
    >
      <Stats>
        <Stat label="Money in" value={moneyShort(sum('receipt'))} note={plural(live.filter((t) => t.kind === 'receipt').length, 'receipt')} />
        <Stat label="Money out" value={moneyShort(sum('payment'))} note={`${plural(live.filter((t) => t.kind === 'payment').length, 'payment')}, before payroll`} />
        <Stat label="Not finished" value={String(waiting.length)} note="Drafts, approvals and items to post" />
        <Stat label="Matched to bank" value={live.length ? `${Math.round((live.filter((t) => t.status === 'reconciled').length / live.length) * 100)}%` : 'N/A'} note="of posted items" />
      </Stats>
      <div className="ob-toolbar">
        <Segmented label="Status" value={state} onChange={setState} options={[{ id: 'all', label: 'All', count: scoped.length }, { id: 'waiting', label: 'Not finished', count: waiting.length }, { id: 'posted', label: 'Posted' }, { id: 'reconciled', label: 'Matched' }, { id: 'reversed', label: 'Reversed' }]} />
        <SearchBox value={query} onChange={setQuery} placeholder="Name, reference or purpose" />
        <Select aria-label="Direction" value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">In and out</option><option value="receipt">Money in</option><option value="payment">Money out</option><option value="transfer">Between accounts</option><option value="reversal">Reversals</option></Select>
      </div>
      <DataTable label="Transactions" rows={shown} columns={columns} rowId={(t) => t.id} onOpen={(t) => setOpen(t.id)} initialSort={{ id: 'date', desc: true }} empty={<Empty icon={Repeat} title="No transactions match">Try another quarter, unit or status.</Empty>} />
      <TxDrawer id={open} onClose={() => setOpen('')} onOpen={setOpen} />
      <TxForm open={creating} onClose={() => setCreating(false)} />
    </Page>
  );
};

export default Transactions;
