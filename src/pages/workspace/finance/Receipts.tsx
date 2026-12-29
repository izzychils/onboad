import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Printer, Receipt as ReceiptIcon } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { query } from '../../../lib/api/client';
import { useApi, usePages } from '../../../lib/api/query';
import type { Customer, Invoice, Receipt, ReceiptsPage } from '../../../types/api';
import { day, money, plural } from '../../../lib/format';
import { useOrgNavigate, useOrgPath, useSettled } from '../../../lib/hooks';
import { ReceiptPaper, partyOf } from '../../../components/finance/Paper';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { FileLink } from '../../../components/ui/files';
import { More, Waiting } from '../../../components/ui/forms';
import { Badge, Empty, LinkButton, Notice, Page, SearchBox } from '../../../components/ui/kit';

const Receipts: React.FC = () => {
  const { at } = useWorkspace();
  const go = useOrgNavigate();
  const [text, setText] = useState('');
  const page = usePages<Receipt, ReceiptsPage>(at(`/receipts${query({ q: useSettled(text.trim(), 300) })}`), (a) => a.receipts);
  const columns: Column<Receipt>[] = [
    { id: 'who', label: 'Customer', cell: (r) => <span className="ob-cell-two">{r.from}<small>{r.receiptNo}</small></span>, sort: (r) => r.from },
    { id: 'date', label: 'Received', cell: (r) => day(r.date), sort: (r) => r.date },
    { id: 'for', label: 'For', cell: (r) => r.invoices.map((i) => i.number).join(', ') || r.memo, minor: true },
    { id: 'status', label: 'Status', cell: (r) => (r.cancelled ? <Badge tone="bad">Cancelled</Badge> : <Badge tone="good">Received</Badge>) },
    { id: 'amount', label: 'Amount', align: 'end', cell: (r) => money(r.amount, r.currency), sort: (r) => r.amount },
  ];
  return (
    <Page title="Receipts" lead="Proof of payment for customers. A receipt is made only when a payment is posted.">
      <div className="ob-toolbar"><SearchBox value={text} onChange={setText} placeholder="Customer, number or reference" /></div>
      <Waiting of={page} rows={8}>
        <DataTable label="Receipts" rows={page.rows} columns={columns} rowId={(r) => r.id} onOpen={(r) => go(`finance/receipts/${r.id}`)} initialSort={{ id: 'date', desc: true }} empty={<Empty icon={ReceiptIcon} title="No receipts here">Post a customer payment and its receipt appears.</Empty>} />
        <More of={page} />
      </Waiting>
    </Page>
  );
};

export const ReceiptDetail: React.FC = () => {
  const { id = '' } = useParams();
  const { at, can, units, unit } = useWorkspace();
  const { to } = useOrgPath();
  const page = useApi<Receipt>(at(`/receipts/${id}`));
  const receipt = page.data;
  const first = receipt?.invoices[0]?.invoiceId;
  const invoice = useApi<Invoice>(first && can('invoice.view') ? at(`/invoices/${first}`) : null).data;
  const customers = useApi<Customer[]>(receipt?.customerId && can('customers.view') ? at('/customers') : null).data ?? [];
  const customer = customers.find((c) => c.id === receipt?.customerId);
  // The unit that was paid signs the receipt. The PDF always has the right one.
  const brand = (unit(invoice?.unitId ?? customer?.unitId) ?? units[0])?.brand;
  return (
    <Page
      title={receipt?.receiptNo ?? 'Receipt'}
      lead={receipt && `${receipt.from}, ${plural(Math.max(1, receipt.invoices.length), 'item')}`}
      aside={<><LinkButton tone="quiet" icon={ArrowLeft} to={to('finance/receipts')}>Receipts</LinkButton>{receipt && can('ledger.view') && <LinkButton to={to(`finance/transactions?open=${receipt.id}`)}>See the transaction</LinkButton>}{receipt && <FileLink tone="ink" icon={Printer} path={at(`/receipts/${receipt.id}/pdf`)}>Open the PDF</FileLink>}</>}
    >
      <Waiting of={page}>
        {receipt && brand && (
          <>
            {receipt.cancelled && <Notice tone="warn">This payment was reversed, so the receipt is cancelled.</Notice>}
            <ReceiptPaper receipt={receipt} brand={brand} customer={partyOf(customer)} />
          </>
        )}
      </Waiting>
    </Page>
  );
};

export default Receipts;
