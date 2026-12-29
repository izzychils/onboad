import React from 'react';
import { motion } from 'framer-motion';
import type { Brand, CurrencyCode, Customer, Day, InvoiceBrand, InvoiceLine, Receipt } from '../../types/api';
import { lineTotals } from '../../lib/finance';
import { day, money } from '../../lib/format';

type Letterhead = Omit<Brand, 'logo'> & { logo?: string | null };

/** The branded sheet shared by invoices, receipts and payslips. It prints on its own. */
export const Paper: React.FC<{ brand: Letterhead; kind: string; number: string; footer?: string; children: React.ReactNode }> = ({ brand, kind, number, footer = brand.footer, children }) => (
  <div className="ob-paper-wrap">
    <motion.article className="ob-paper" initial={{ opacity: 0, y: 26, rotate: -0.6 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
      <header>
        <div className="ob-paper-brand">
          {brand.logo ? <img src={brand.logo} alt={`${brand.tradingName} logo`} /> : <span aria-hidden>{brand.tradingName.slice(0, 2).toUpperCase()}</span>}
          <div><strong>{brand.tradingName}</strong><small>{brand.registeredName}<br />{brand.address}<br />{[brand.email, brand.phone].filter(Boolean).join(', ')}</small></div>
        </div>
        <div className="ob-paper-kind"><h2>{kind}</h2><span>{number}</span></div>
      </header>
      {children}
      <footer>{footer}{brand.taxId && <small>Tax number {brand.taxId}</small>}</footer>
    </motion.article>
  </div>
);

/** The totals, with the stamp in the empty space beside them. */
export const Sum: React.FC<{ stamp?: string; children: React.ReactNode }> = ({ stamp, children }) => (
  <div className="ob-paper-sum">
    {stamp && <motion.span className={`ob-stamp ${['Overdue', 'Cancelled', 'Void'].includes(stamp) ? 'is-bad' : ''}`} initial={{ opacity: 0, scale: 1.7, rotate: -2 }} animate={{ opacity: 0.85, scale: 1, rotate: -8 }} transition={{ delay: 0.45, type: 'spring', stiffness: 320, damping: 19 }}>{stamp}</motion.span>}
    <dl className="ob-paper-total">{children}</dl>
  </div>
);

interface Party { name: string; legalName?: string; location?: string; contact?: string; email?: string }
export const partyOf = (c?: Customer): Party | undefined => c && { name: c.name, legalName: c.legalName, location: c.location, contact: c.contacts[0]?.name, email: c.contacts[0]?.email };

/** An issued invoice keeps the look of its day. A draft wears what the unit has now. */
export const letterheadOf = (brand: InvoiceBrand): Letterhead => ({ tradingName: brand.name, logo: brand.logoUrl, registeredName: brand.legalName, address: brand.address, email: brand.email, phone: brand.phone, payTo: brand.payTo, taxId: brand.taxId, footer: brand.footer });

const Whom: React.FC<{ party?: Party; label: string }> = ({ party, label }) => (
  <div><h3>{label}</h3><strong>{party ? party.legalName || party.name : 'Choose a customer'}</strong>{party && <small>{party.location}<br />{[party.contact, party.email].filter(Boolean).join(', ')}</small>}</div>
);

interface Bill {
  number: string;
  issueDate: Day;
  dueDate: Day;
  currency: CurrencyCode;
  recognition: 'immediate' | 'term';
  termStart: Day | null;
  termEnd: Day | null;
  notes: string;
  lines: InvoiceLine[];
  /** From the backend, once it is saved. Before that the browser adds it up. */
  total?: number;
}

const sums = (l: InvoiceLine) => {
  const t = lineTotals({ description: l.description, accountId: l.accountId, qty: Number(l.qty), unitPrice: l.unitPrice, discountPct: Number(l.discountPct), taxPct: Number(l.taxPct) });
  const net = l.net ?? t.net;
  const tax = l.tax ?? t.tax;
  return { gross: t.gross, net, tax };
};
export const billTotal = (lines: InvoiceLine[]): number => lines.map(sums).reduce((n, t) => n + t.net + t.tax, 0);

export const InvoicePaper: React.FC<{ bill: Bill; brand: Letterhead; customer?: Party; received?: number; credited?: number; stamp?: string }> = ({ bill, brand, customer, received = 0, credited = 0, stamp }) => {
  const parts = bill.lines.map(sums);
  const add = (key: 'gross' | 'net' | 'tax') => parts.reduce((n, p) => n + p[key], 0);
  const discount = add('gross') - add('net');
  const total = bill.total ?? add('net') + add('tax');
  const show = (value: number) => money(value, bill.currency);
  return (
    <Paper brand={brand} kind="Invoice" number={bill.number || 'Number set when saved'}>
      <section className="ob-paper-meta">
        <Whom party={customer} label="Bill to" />
        <dl><div><dt>Date</dt><dd>{day(bill.issueDate)}</dd></div><div><dt>Due</dt><dd>{day(bill.dueDate)}</dd></div>{bill.recognition === 'term' && bill.termStart && bill.termEnd && <div><dt>Term</dt><dd>{day(bill.termStart)} to {day(bill.termEnd)}</dd></div>}</dl>
      </section>
      <table>
        <thead><tr><th>Description</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
        <tbody>
          {bill.lines.map((l, i) => {
            const [off, tax] = [Number(l.discountPct), Number(l.taxPct)];
            return <tr key={i}><td>{l.description || 'Description'}{(off > 0 || tax > 0) && <small>{[off > 0 && `${off}% discount`, tax > 0 && `${tax}% VAT`].filter(Boolean).join(', ')}</small>}</td><td>{Number(l.qty).toLocaleString('en-NG')}</td><td>{show(l.unitPrice)}</td><td>{show(parts[i].net)}</td></tr>;
          })}
        </tbody>
      </table>
      <Sum stamp={stamp}>
        {discount > 0 && <div><dt>Before discount</dt><dd>{show(add('gross'))}</dd></div>}
        {discount > 0 && <div><dt>Discount</dt><dd>-{show(discount)}</dd></div>}
        {add('tax') > 0 && <div><dt>VAT</dt><dd>{show(add('tax'))}</dd></div>}
        <div className="is-total"><dt>Total</dt><dd>{show(total)}</dd></div>
        {received > 0 && <div><dt>Paid</dt><dd>-{show(received)}</dd></div>}
        {credited > 0 && <div><dt>Credit notes</dt><dd>-{show(credited)}</dd></div>}
        {(received > 0 || credited > 0) && <div className="is-total"><dt>Still to pay</dt><dd>{show(Math.max(0, total - received - credited))}</dd></div>}
      </Sum>
      <section className="ob-paper-pay"><h3>How to pay</h3><p>{brand.payTo}<br />Use {bill.number || 'the invoice number'} as the reference.</p>{bill.notes && <p>{bill.notes}</p>}</section>
    </Paper>
  );
};

export const ReceiptPaper: React.FC<{ receipt: Receipt; brand: Letterhead; customer?: Party }> = ({ receipt, brand, customer }) => {
  const show = (value: number) => money(value, receipt.currency);
  const billed = receipt.invoices.reduce((n, i) => n + i.amount, 0);
  const owed = receipt.invoices.reduce((n, i) => n + i.outstanding, 0);
  return (
    <Paper brand={brand} kind="Receipt" number={receipt.receiptNo} footer="Thank you for your payment.">
      <section className="ob-paper-meta">
        <Whom party={customer ?? { name: receipt.from }} label="Received from" />
        <dl><div><dt>Date</dt><dd>{day(receipt.date)}</dd></div><div><dt>How</dt><dd>{receipt.channel}</dd></div><div><dt>Reference</dt><dd>{receipt.externalRef || receipt.ref}</dd></div></dl>
      </section>
      <table>
        <thead><tr><th>For</th><th>Amount</th></tr></thead>
        <tbody>
          {receipt.invoices.map((i) => <tr key={i.invoiceId}><td>Invoice {i.number}</td><td>{show(i.amount)}</td></tr>)}
          {receipt.amount !== billed && <tr><td>{receipt.memo || 'Payment'}</td><td>{show(receipt.amount - billed)}</td></tr>}
        </tbody>
      </table>
      <Sum stamp={receipt.cancelled ? 'Cancelled' : 'Received'}>
        <div className="is-total"><dt>Received</dt><dd>{show(receipt.amount)}</dd></div>
        {receipt.invoices.length > 0 && <div><dt>Still to pay on {receipt.invoices.length === 1 ? 'this invoice' : 'these invoices'}</dt><dd>{show(owed)}</dd></div>}
      </Sum>
    </Paper>
  );
};
