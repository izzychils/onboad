import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Printer, Receipt } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import type { Transaction } from '../../../types/workspace';
import { invoiceState } from '../../../lib/finance';
import { day, money, plural, quarterLabel } from '../../../lib/format';
import { useOrgNavigate, useOrgPath } from '../../../lib/hooks';
import { ReceiptPaper } from '../../../components/finance/Paper';
import { TxBadge } from '../../../components/finance/TxParts';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Button, Empty, LinkButton, Notice, Page, SearchBox } from '../../../components/ui/kit';

const Receipts: React.FC = () => {
  const { view, inQuarter, inUnit, filters } = useWorkspace();
  const go = useOrgNavigate();
  const [query, setQuery] = useState('');
  const unitOf = (t: Transaction) => view.invoices.find((i) => i.id === t.allocations[0]?.invoiceId)?.unitId ?? t.splits[0]?.unitId ?? '';
  const rows = view.transactions.filter((t) => t.receiptNo && inQuarter(t.postingDate) && inUnit(unitOf(t)) && `${t.receiptNo} ${t.counterparty} ${t.externalRef}`.toLowerCase().includes(query.trim().toLowerCase()));
  const columns: Column<Transaction>[] = [
    { id: 'who', label: 'Customer', cell: (t) => <span className="ob-cell-two">{t.counterparty}<small>{t.receiptNo}</small></span>, sort: (t) => t.counterparty },
    { id: 'date', label: 'Received', cell: (t) => day(t.occurredAt), sort: (t) => t.occurredAt },
    { id: 'for', label: 'For', cell: (t) => t.memo, minor: true },
    { id: 'status', label: 'Status', cell: (t) => <TxBadge tx={t} /> },
    { id: 'amount', label: 'Amount', align: 'end', cell: (t) => money(t.amount, t.currency), sort: (t) => t.amount },
  ];
  return (
    <Page title="Receipts" lead={`Proof of payment for customers, ${quarterLabel(filters.quarter)}. A receipt is made only when a payment is posted.`}>
      <div className="ob-toolbar"><SearchBox value={query} onChange={setQuery} placeholder="Customer, number or reference" /></div>
      <DataTable label="Receipts" rows={rows} columns={columns} rowId={(t) => t.id} onOpen={(t) => go(`finance/receipts/${t.id}`)} initialSort={{ id: 'date', desc: true }} empty={<Empty icon={Receipt} title="No receipts here">Post a customer payment and its receipt appears.</Empty>} />
    </Page>
  );
};

export const ReceiptDetail: React.FC = () => {
  const { id = '' } = useParams();
  const { view, unit, paid } = useWorkspace();
  const { to } = useOrgPath();
  const tx = view.transactions.find((t) => t.id === id && t.receiptNo);
  if (!tx) return <Page title="Receipt"><Empty icon={Receipt} title="This receipt is not available" action={<LinkButton to={to('finance/receipts')}>All receipts</LinkButton>}>Only posted customer payments have a receipt.</Empty></Page>;
  const invoices = view.invoices.filter((i) => tx.allocations.some((a) => a.invoiceId === i.id));
  const lines = [
    ...tx.allocations.map((a) => ({ label: `Invoice ${view.invoices.find((i) => i.id === a.invoiceId)?.number ?? ''}`, amount: a.amount })),
    // A processor's fee is our cost. The customer still paid the full amount.
    ...tx.splits.filter((s) => s.amount > 0).map((s) => ({ label: s.note || tx.memo, amount: s.amount })),
  ];
  return (
    <Page title={tx.receiptNo} lead={`${tx.counterparty}, ${plural(lines.length, 'item')}`} aside={<><LinkButton tone="quiet" icon={ArrowLeft} to={to('finance/receipts')}>Receipts</LinkButton><LinkButton to={to(`finance/transactions?open=${tx.id}`)}>See the transaction</LinkButton><Button tone="ink" icon={Printer} onClick={() => window.print()}>Print or save PDF</Button></>}>
      {tx.status === 'reversed' && <Notice tone="warn">This payment was reversed, so the receipt is cancelled. Reason: {tx.reason}</Notice>}
      <ReceiptPaper tx={tx} unit={unit(invoices[0]?.unitId ?? tx.splits[0]?.unitId)} customer={view.customers.find((c) => c.id === tx.customerId)} lines={lines} currency={tx.currency} balance={invoices.length ? invoices.reduce((n, i) => n + invoiceState(i, paid).outstanding, 0) : undefined} />
    </Page>
  );
};

export default Receipts;
