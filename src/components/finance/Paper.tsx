import React from 'react';
import { motion } from 'framer-motion';
import type { BrandProfile, Currency, Customer, Invoice, Transaction, Unit } from '../../types/workspace';
import { invoiceTotals, lineTotals } from '../../lib/finance';
import { day, money } from '../../lib/format';

/** The branded sheet shared by invoices, receipts and payslips. It prints on its own. */
export const Paper: React.FC<{ brand: BrandProfile; kind: string; number: string; footer?: string; children: React.ReactNode }> = ({ brand, kind, number, footer = brand.footer, children }) => (
  <div className="ob-paper-wrap">
    <motion.article className="ob-paper" initial={{ opacity: 0, y: 26, rotate: -0.6 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
      <header>
        <div className="ob-paper-brand">
          {brand.logo ? <img src={brand.logo} alt={`${brand.tradingName} logo`} /> : <span aria-hidden>{brand.tradingName.slice(0, 2).toUpperCase()}</span>}
          <div><strong>{brand.tradingName}</strong><small>{brand.registeredName}<br />{brand.address}<br />{brand.email}{brand.phone && `, ${brand.phone}`}</small></div>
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

const BillTo: React.FC<{ customer?: Customer; name?: string; label: string }> = ({ customer, name, label }) => (
  <div><h3>{label}</h3><strong>{customer?.legalName ?? name ?? 'Choose a customer'}</strong>{customer && <small>{customer.location}<br />{customer.contacts[0]?.name}, {customer.contacts[0]?.email}</small>}</div>
);

export const InvoicePaper: React.FC<{ invoice: Invoice; unit?: Unit; customer?: Customer; received?: number; credited?: number; stamp?: string }> = ({ invoice, unit, customer, received = 0, credited = 0, stamp }) => {
  if (!unit) return null;
  const t = invoiceTotals(invoice);
  const show = (value: number) => money(value, invoice.currency);
  return (
    <Paper brand={unit.brand} kind="Invoice" number={invoice.number || 'Number set when saved'}>
      <section className="ob-paper-meta">
        <BillTo customer={customer} label="Bill to" />
        <dl><div><dt>Date</dt><dd>{day(invoice.issueDate)}</dd></div><div><dt>Due</dt><dd>{day(invoice.dueDate)}</dd></div>{invoice.recognition === 'term' && invoice.termStart && <div><dt>Term</dt><dd>{day(invoice.termStart)} to {day(invoice.termEnd)}</dd></div>}</dl>
      </section>
      <table>
        <thead><tr><th>Description</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
        <tbody>
          {invoice.lines.map((l, i) => (
            <tr key={i}><td>{l.description || 'Description'}{(l.discountPct > 0 || l.taxPct > 0) && <small>{[l.discountPct > 0 && `${l.discountPct}% discount`, l.taxPct > 0 && `${l.taxPct}% VAT`].filter(Boolean).join(', ')}</small>}</td><td>{l.qty.toLocaleString('en-NG')}</td><td>{show(l.unitPrice)}</td><td>{show(lineTotals(l).net)}</td></tr>
          ))}
        </tbody>
      </table>
      <Sum stamp={stamp}>
        {t.discount > 0 && <div><dt>Before discount</dt><dd>{show(t.gross)}</dd></div>}
        {t.discount > 0 && <div><dt>Discount</dt><dd>-{show(t.discount)}</dd></div>}
        {t.tax > 0 && <div><dt>VAT</dt><dd>{show(t.tax)}</dd></div>}
        <div className="is-total"><dt>Total</dt><dd>{show(t.total)}</dd></div>
        {received > 0 && <div><dt>Paid</dt><dd>-{show(received)}</dd></div>}
        {credited > 0 && <div><dt>Credit notes</dt><dd>-{show(credited)}</dd></div>}
        {(received > 0 || credited > 0) && <div className="is-total"><dt>Still to pay</dt><dd>{show(Math.max(0, t.total - received - credited))}</dd></div>}
      </Sum>
      <section className="ob-paper-pay"><h3>How to pay</h3><p>{unit.brand.payTo}<br />Use {invoice.number || 'the invoice number'} as the reference.</p>{invoice.notes && <p>{invoice.notes}</p>}</section>
    </Paper>
  );
};

export const ReceiptPaper: React.FC<{ tx: Transaction; unit?: Unit; customer?: Customer; lines: Array<{ label: string; amount: number }>; balance?: number; currency: Currency }> = ({ tx, unit, customer, lines, balance, currency }) => {
  if (!unit) return null;
  return (
    <Paper brand={unit.brand} kind="Receipt" number={tx.receiptNo ?? tx.ref} footer="Thank you for your payment.">
      <section className="ob-paper-meta">
        <BillTo customer={customer} name={tx.counterparty} label="Received from" />
        <dl><div><dt>Date</dt><dd>{day(tx.occurredAt)}</dd></div><div><dt>How</dt><dd>{tx.channel}</dd></div><div><dt>Reference</dt><dd>{tx.externalRef || tx.ref}</dd></div></dl>
      </section>
      <table><thead><tr><th>For</th><th>Amount</th></tr></thead><tbody>{lines.map((l, i) => <tr key={i}><td>{l.label}</td><td>{money(l.amount, currency)}</td></tr>)}</tbody></table>
      <Sum stamp={tx.status === 'reversed' ? 'Cancelled' : 'Received'}><div className="is-total"><dt>Received</dt><dd>{money(lines.reduce((n, l) => n + l.amount, 0), currency)}</dd></div>{balance !== undefined && <div><dt>Still to pay on these invoices</dt><dd>{money(balance, currency)}</dd></div>}</Sum>
    </Paper>
  );
};
