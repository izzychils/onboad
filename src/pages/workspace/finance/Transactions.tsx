import React, { useState } from 'react';
import { Plus, Repeat } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { query } from '../../../lib/api/client';
import { useApi, usePages } from '../../../lib/api/query';
import type { InvoicesPage, Transaction, TransactionsPage } from '../../../types/api';
import { day, moneyShort, plural, quarterLabel } from '../../../lib/format';
import { useCreateFlag, useSettled } from '../../../lib/hooks';
import { useAccounts } from '../../../components/finance/accounts';
import { TxAmount, TxBadge, TxDrawer, TxForm } from '../../../components/finance/TxParts';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { FileLink } from '../../../components/ui/files';
import { More, Waiting } from '../../../components/ui/forms';
import { Button, Empty, Page, SearchBox, Segmented, Select, Stat, Stats, useParam } from '../../../components/ui/kit';

const Transactions: React.FC = () => {
  const { at, can, filters, unitFilter } = useWorkspace();
  const { banks, accountName } = useAccounts();
  const [open, setOpen] = useParam('open');
  const [state, setState] = useParam('state', 'all');
  const [kind, setKind] = useParam('kind', 'all');
  const [account, setAccount] = useParam('account', 'all');
  const [text, setText] = useState('');
  const [creating, setCreating] = useCreateFlag(can('finance.record'));
  const q = useSettled(text.trim(), 300);

  const page = usePages<Transaction, TransactionsPage>(at(`/transactions${query({ quarter: filters.quarter, unit: unitFilter, currency: filters.currency, status: state, kind, account, q })}`), (a) => a.transactions);
  const invoices = useApi<InvoicesPage>(can('invoice.view') ? at('/invoices?limit=200') : null).data?.invoices ?? [];
  const purpose = (t: Transaction) => (t.kind === 'transfer' ? 'Between accounts' : t.allocations.length ? invoices.find((i) => i.id === t.allocations[0].invoiceId)?.number ?? 'Invoice' : accountName(t.splits[0]?.accountId));
  const sum = page.data?.summary;

  const columns: Column<Transaction>[] = [
    { id: 'who', label: 'Who', cell: (t) => <span className="ob-cell-two">{t.counterparty}<small>{t.memo || t.ref}</small></span>, sort: (t) => t.counterparty },
    { id: 'date', label: 'Date', cell: (t) => day(t.postingDate), sort: (t) => t.postingDate },
    { id: 'for', label: 'Category', cell: purpose, sort: purpose, minor: true },
    { id: 'account', label: 'Account', cell: (t) => accountName(t.bankAccountId), sort: (t) => accountName(t.bankAccountId), minor: true },
    { id: 'status', label: 'Status', cell: (t) => <TxBadge tx={t} />, sort: (t) => t.status },
    { id: 'amount', label: 'Amount', cell: (t) => <TxAmount tx={t} />, sort: (t) => t.baseAmount ?? t.amount, align: 'end' },
  ];

  return (
    <Page
      title="Transactions"
      lead={`Every movement of money in ${quarterLabel(filters.quarter)}, with who recorded it and why.`}
      aside={<>{can('export') && <FileLink path={at(`/exports/transactions.csv?quarter=${filters.quarter}`)}>Download CSV</FileLink>}{can('finance.record') && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>Record</Button>}</>}
    >
      {sum && (
        <Stats>
          <Stat label="Money in" value={moneyShort(sum.moneyIn)} note={plural(sum.receipts, 'receipt')} />
          <Stat label="Money out" value={moneyShort(sum.moneyOut)} note={plural(sum.payments, 'payment')} />
          <Stat label="Not finished" value={String(sum.unfinished)} note="Drafts, approvals and items to post" />
          <Stat label="Matched to bank" value={sum.posted ? `${Math.round((sum.matched / sum.posted) * 100)}%` : 'N/A'} note={`${sum.matched} of ${plural(sum.posted, 'posted item')}`} />
        </Stats>
      )}
      <div className="ob-toolbar">
        <Segmented label="Status" value={state} onChange={setState} options={[{ id: 'all', label: 'All' }, { id: 'waiting', label: 'Not finished', count: sum?.unfinished }, { id: 'posted', label: 'Posted' }, { id: 'reconciled', label: 'Matched' }, { id: 'reversed', label: 'Reversed' }]} />
        <SearchBox value={text} onChange={setText} placeholder="Name, reference or purpose" />
        <Select aria-label="Direction" value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">In and out</option><option value="receipt">Money in</option><option value="payment">Money out</option><option value="transfer">Between accounts</option><option value="reversal">Reversals</option></Select>
        <Select aria-label="Account" value={account} onChange={(e) => setAccount(e.target.value)}><option value="all">Every account</option>{banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
      </div>
      <Waiting of={page} rows={8}>
        <DataTable label="Transactions" rows={page.rows} columns={columns} rowId={(t) => t.id} onOpen={(t) => setOpen(t.id)} initialSort={{ id: 'date', desc: true }} empty={<Empty icon={Repeat} title="No transactions match">Try another quarter, unit or status.</Empty>} />
        <More of={page} />
      </Waiting>
      <TxDrawer id={open} onClose={() => setOpen('')} onOpen={setOpen} />
      <TxForm open={creating} onClose={() => setCreating(false)} onSaved={(tx) => setOpen(tx.id)} />
    </Page>
  );
};

export default Transactions;
