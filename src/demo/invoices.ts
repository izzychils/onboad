import type * as Api from '../types/api';
import type { Invoice, Transaction, WorkTask } from '../types/workspace';
import { creditInvoice, issueInvoice, saveInvoice, voidInvoice } from '../lib/actions';
import { invoiceState, invoiceTotals, lineTotals, recognitionSchedule } from '../lib/finance';
import { addDays, day, localDate, money, monthEnd, patch, today, uid } from '../lib/format';
import { found, holds, no, ok, once, page, type OrgCall, type Route } from './kernel';
import { paidOf } from './money';
import { versionOf } from './store';
import { taskOut } from './work';

/* Invoices and receipts. */

const invoiceOut = (c: OrgCall, i: Invoice): Api.Invoice => {
  const s = invoiceState(i, paidOf(c.data));
  return {
    id: i.id, number: i.number, unitId: i.unitId, customerId: i.customerId, status: i.status, label: s.status, received: s.received, credited: s.credited, outstanding: s.outstanding, daysLate: s.daysLate, issueDate: i.issueDate, dueDate: i.dueDate, currency: i.currency, fxRate: i.fxRate,
    total: s.total, tax: invoiceTotals(i).tax, recognition: i.recognition, termStart: i.termStart || null, termEnd: i.termEnd || null, notes: i.notes, approvedBy: i.approvedBy ?? null, voidReason: i.voidReason ?? '', createdBy: i.createdBy, version: versionOf(i),
  };
};

const find = (c: OrgCall) => found(c.view.invoices.find((i) => i.id === c.params.id), 'invoice');

const invoiceDetail = (c: OrgCall, i: Invoice): Api.InvoiceDetail => {
  const unit = c.data.units.find((u) => u.id === i.unitId);
  const customer = c.data.customers.find((x) => x.id === i.customerId);
  return {
    ...invoiceOut(c, i),
    lines: i.lines.map((l) => { const t = lineTotals(l); return { ...l, net: t.net, tax: t.tax }; }),
    payments: c.data.transactions.filter((t) => t.kind !== 'reversal' && t.allocations.some((a) => a.invoiceId === i.id)).map((t) => ({ transactionId: t.id, ref: t.ref, receiptNo: t.receiptNo ?? null, kind: t.kind, date: localDate(t.occurredAt), amount: t.allocations.find((a) => a.invoiceId === i.id)?.amount ?? 0, status: t.status })),
    creditNotes: i.creditNotes,
    revenuePlan: recognitionSchedule(i).map((step) => { const date = i.termEnd && monthEnd(step.period) > i.termEnd ? i.termEnd : monthEnd(step.period); return { month: `${step.period}-01`, date, accountId: i.lines[0].accountId, amount: step.amount, posted: i.status === 'issued' && date <= today() }; }),
    brand: unit && (i.status === 'issued' || i.status === 'void')
      ? {
          name: unit.brand.tradingName, legalName: unit.brand.registeredName, address: unit.brand.address, email: unit.brand.email, phone: unit.brand.phone, payTo: unit.brand.payTo, taxId: unit.brand.taxId, footer: unit.brand.footer, logoUrl: unit.brand.logo ?? null,
          customer: { name: customer?.name ?? '', legalName: customer?.legalName ?? '', location: customer?.location ?? '', contact: customer?.contacts[0]?.name ?? '', email: customer?.contacts[0]?.email ?? '' },
        }
      : null,
    history: i.history,
  };
};

interface Form {
  unitId: string;
  customerId: string;
  issueDate: string;
  dueDate?: string;
  currency?: Invoice['currency'];
  fxRate?: number | string;
  recognition?: Invoice['recognition'];
  termStart?: string | null;
  termEnd?: string | null;
  notes?: string;
  lines: Array<{ description: string; qty?: number; unitPrice: number; discountPct?: number; taxPct?: number; accountId: string }>;
  then?: 'draft' | 'issue';
}

const draftOf = (c: OrgCall, body: Form, old?: Invoice): Invoice => {
  if (!c.view.customers.some((x) => x.id === body.customerId && x.unitId === body.unitId)) throw no(422, 'invalid', 'Choose a customer from the list.', 'customerId');
  const income = new Set(c.data.accounts.filter((a) => a.type === 'revenue' || a.type === 'other_income').map((a) => a.id));
  if (body.lines.some((l) => !income.has(l.accountId))) throw no(422, 'invalid', 'Choose what each line earns from the list.', 'lines');
  const currency = body.currency ?? 'NGN';
  if (currency !== 'NGN' && !Number(body.fxRate)) throw no(422, 'invalid', `Add the ${currency} exchange rate.`, 'fxRate');
  return {
    id: old?.id ?? uid('inv'), number: old?.number ?? '', unitId: body.unitId, customerId: body.customerId, issueDate: body.issueDate, dueDate: body.dueDate ?? addDays(body.issueDate, 21), status: 'draft', currency, fxRate: currency === 'NGN' ? 1 : Number(body.fxRate),
    recognition: body.recognition ?? 'immediate', termStart: body.termStart ?? undefined, termEnd: body.termEnd ?? undefined, notes: body.notes ?? '', creditNotes: [], createdBy: old?.createdBy ?? c.me.id, history: old?.history ?? [],
    lines: body.lines.map((l) => ({ description: l.description, qty: l.qty ?? 1, unitPrice: l.unitPrice, discountPct: l.discountPct ?? 0, taxPct: l.taxPct ?? 0, accountId: l.accountId })),
  };
};

const notAhead = (date: string) => {
  if (date > today()) throw no(422, 'invalid', 'The invoice date is in the future. Issue it on that day.', 'issueDate');
};

const save = (c: OrgCall, body: Form, old?: Invoice) => {
  const draft = draftOf(c, body, old);
  const issue = body.then === 'issue';
  if (issue) notAhead(draft.issueDate);
  if (old && old.status !== 'draft' && old.status !== 'approved') throw no(409, 'wrong_status', 'This invoice is past editing. Add a credit note or void it.');
  c.save(issue ? 'Issued an invoice' : 'Saved a draft invoice', c.data.customers.find((x) => x.id === draft.customerId)?.name ?? '', (data, context) => {
    // An approved draft goes back to being a draft when it changes.
    const start = old ? { ...data, invoices: patch<Invoice>(data.invoices, old.id, { status: 'draft', approvedBy: undefined }) } : data;
    const saved = saveInvoice(draft)(start, context);
    return issue ? issueInvoice(draft.id)(saved, context) : saved;
  });
  return ok(invoiceDetail(c, found(c.data.invoices.find((i) => i.id === draft.id), 'invoice')), issue ? 'Issued.' : 'Draft saved.');
};

interface TermForm {
  unitId: string;
  customerIds: string[];
  issueDate: string;
  dueDate?: string;
  termStart: string;
  termEnd: string;
  accountId: string;
  description: string;
  unitPrice?: number;
  taxPct?: number;
}

const termPreview = (c: OrgCall, form: TermForm): Api.TermPreview => {
  const invoices = form.customerIds.map((id) => {
    const customer = found(c.view.customers.find((x) => x.id === id && x.unitId === form.unitId), 'customer');
    const own = c.data.invoices.filter((i) => i.customerId === id && i.status !== 'void').sort((a, b) => b.issueDate.localeCompare(a.issueDate));
    const billed = own.find((i) => i.termStart && i.termEnd && i.termStart <= form.termEnd && i.termEnd >= form.termStart);
    const unitPrice = own[0]?.lines[0]?.unitPrice ?? form.unitPrice ?? 0;
    const net = customer.quantity * unitPrice;
    return { customerId: id, name: customer.name, quantity: customer.quantity, unitPrice, total: net + Math.round((net * (form.taxPct ?? 0)) / 100), problem: billed ? `Already billed for this term: ${billed.number}.` : unitPrice ? '' : 'No earlier price. Add a price for this customer.' };
  });
  return { invoices, total: invoices.filter((i) => !i.problem).reduce((n, i) => n + i.total, 0), ready: invoices.length > 0 && invoices.every((i) => i.problem === '') };
};

const receiptOut = (c: OrgCall, t: Transaction): Api.Receipt => {
  const paid = paidOf(c.data);
  return {
    id: t.id, receiptNo: t.receiptNo ?? '', ref: t.ref, date: localDate(t.occurredAt), from: t.counterparty, customerId: t.customerId ?? null, amount: t.amount, currency: t.currency, channel: t.channel, externalRef: t.externalRef, memo: t.memo, cancelled: t.status === 'reversed',
    invoices: t.allocations.flatMap((a) => { const i = c.data.invoices.find((x) => x.id === a.invoiceId); return i ? [{ invoiceId: i.id, number: i.number, amount: a.amount, outstanding: invoiceState(i, paid).outstanding }] : []; }),
  };
};
const receipts = (c: OrgCall) => {
  if (!c.can('invoice.view') && !c.can('ledger.view')) throw no(403, 'not_allowed', 'Your role cannot see receipts.');
  return c.view.transactions.filter((t) => t.kind === 'receipt' && t.receiptNo);
};

export const invoiceRoutes: Array<Route<OrgCall>> = [
  ['GET', '/invoices', (c) => {
    c.need('invoice.view', 'Your role cannot see invoices.');
    const { q } = c;
    const nameOf = new Map(c.data.customers.map((x) => [x.id, x.name]));
    const scoped = c.view.invoices.filter((i) => (!q.get('unit') || i.unitId === q.get('unit')) && (!q.get('customer') || i.customerId === q.get('customer'))).map((i) => invoiceOut(c, i));
    const status = q.get('status');
    const rows = scoped
      .filter((i) => (!status || (status === 'Unpaid' ? ['Issued', 'Part paid', 'Overdue'].includes(i.label) : i.label === status)) && holds(`${i.number} ${nameOf.get(i.customerId) ?? ''}`, q.get('q')))
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.number.localeCompare(a.number));
    const part = page(rows, q);
    const summary = Array.from(new Set(scoped.map((i) => i.currency))).sort().map((currency): Api.InvoiceSummary => {
      const own = scoped.filter((i) => i.currency === currency);
      const issued = own.filter((i) => i.status === 'issued');
      const late = issued.filter((i) => i.daysLate > 0);
      const sum = (list: Api.Invoice[], key: 'total' | 'received' | 'outstanding') => list.reduce((n, i) => n + i[key], 0);
      return { currency, billed: sum(issued, 'total'), received: sum(issued, 'received'), outstanding: sum(issued, 'outstanding'), overdue: sum(late, 'outstanding'), overdueCount: late.length, drafts: own.filter((i) => i.status === 'draft' || i.status === 'approved').length };
    });
    return ok({ invoices: part.rows, summary: q.get('next') ? null : summary, next: part.next } satisfies Api.InvoicesPage, 'Invoices');
  }],
  ['POST', '/invoices', (c) => once(c, () => {
    c.need('invoice.manage', 'Your role cannot make invoices.');
    return save(c, c.body as Form);
  })],
  ['POST', '/invoices/term-preview', (c) => {
    c.need('invoice.manage', 'Your role cannot make invoices.');
    return ok(termPreview(c, c.body as TermForm), 'Preview');
  }],
  ['POST', '/invoices/term-drafts', (c) => {
    c.need('invoice.manage', 'Your role cannot make invoices.');
    const form = c.body as TermForm;
    const preview = termPreview(c, form);
    const bad = preview.invoices.find((i) => i.problem);
    if (bad) throw no(409, 'not_ready', `${bad.name}: ${bad.problem}`, null, { invoices: preview.invoices });
    const drafts = preview.invoices.map((row) => draftOf(c, { ...form, customerId: row.customerId, recognition: 'term', lines: [{ description: form.description, qty: row.quantity, unitPrice: row.unitPrice, taxPct: form.taxPct, accountId: form.accountId }] }));
    c.save('Created draft invoices', `${drafts.length} customers`, (data, context) => drafts.reduce((next, draft) => saveInvoice(draft)(next, context), data));
    return ok(c.data.invoices.filter((i) => drafts.some((d) => d.id === i.id)).map((i) => invoiceOut(c, i)), `${drafts.length} drafts made.`);
  }],
  ['POST', '/invoices/issue-many', (c) => {
    c.need('invoice.manage', 'Your role cannot issue invoices.');
    const { invoiceIds } = c.body as { invoiceIds: string[] };
    const chosen = invoiceIds.map((id) => found(c.view.invoices.find((i) => i.id === id), 'invoice'));
    chosen.forEach((i) => notAhead(i.issueDate));
    c.save('Issued invoices', `${chosen.length} invoices`, (data, context) => chosen.reduce((next, i) => issueInvoice(i.id)(next, context), data));
    return ok({ issued: invoiceIds }, `${chosen.length} issued.`);
  }],
  ['POST', '/invoices/chase', (c) => {
    c.need('invoice.manage', 'Your role cannot chase invoices.');
    const late = c.view.invoices.map((i) => ({ i, s: invoiceState(i, paidOf(c.data)) })).filter(({ i, s }) => s.daysLate > 0 && !c.data.tasks.some((t) => t.source === i.number && t.status !== 'Done'));
    const made = late.map(({ i, s }): WorkTask => {
      const customer = c.data.customers.find((x) => x.id === i.customerId);
      return {
        id: uid('k'), title: `Chase ${customer?.name ?? 'the customer'} for ${i.number}`, description: `${money(s.outstanding, i.currency)} was due on ${day(i.dueDate)}.`, unitId: i.unitId, assigneeId: customer?.ownerId ?? c.me.id, createdBy: c.me.id, status: 'Ready', priority: 'High', due: addDays(today(), 1),
        estimateHours: 0, actualHours: 0, dependsOn: [], subtasks: [], acceptance: [], comments: [], source: i.number, history: [{ at: c.now, by: c.me.id, text: `Created from ${i.number}` }],
      };
    });
    if (made.length) c.save('Asked for late invoices to be chased', `${made.length} invoices`, (data) => ({ ...data, tasks: [...made, ...data.tasks] }));
    return ok(made.map((t) => taskOut(c, t)), made.length ? `${made.length} tasks made.` : 'Every late invoice is being chased already.');
  }],
  ['GET', '/invoices/:id', (c) => {
    c.need('invoice.view', 'Your role cannot see invoices.');
    return ok(invoiceDetail(c, find(c)), 'Invoice');
  }],
  ['PATCH', '/invoices/:id', (c) => {
    c.need('invoice.manage', 'Your role cannot change invoices.');
    const old = find(c);
    return save(c, c.fresh<Form>(old), old);
  }],
  ['POST', '/invoices/:id/approve', (c) => {
    if (!c.can('invoice.manage') && !c.can('finance.approve')) throw no(403, 'not_allowed', 'Your role cannot approve invoices.');
    const invoice = find(c);
    c.fresh(invoice);
    if (invoice.status !== 'draft') throw no(409, 'wrong_status', 'Only a draft can be approved.');
    c.save('Approved an invoice', invoice.number, (data) => ({ ...data, invoices: patch<Invoice>(data.invoices, invoice.id, { status: 'approved', approvedBy: c.me.id, history: [...invoice.history, { at: c.now, by: c.me.id, text: 'Approved' }] }) }));
    return ok(invoiceDetail(c, find(c)), 'Approved.');
  }],
  ['POST', '/invoices/:id/issue', (c) => {
    const invoice = find(c);
    c.fresh(invoice);
    notAhead(invoice.issueDate);
    c.save('Issued an invoice', invoice.number, issueInvoice(invoice.id));
    return ok(invoiceDetail(c, find(c)), 'Issued.');
  }],
  ['POST', '/invoices/:id/void', (c) => {
    const invoice = find(c);
    const { reason } = c.fresh<{ reason: string }>(invoice);
    if (invoice.status === 'void') throw no(409, 'wrong_status', 'This invoice is already void.');
    c.save('Voided an invoice', `${invoice.number}: ${reason}`, voidInvoice(invoice.id, reason));
    return ok(invoiceDetail(c, find(c)), 'Void. The number is not used again.');
  }],
  ['POST', '/invoices/:id/credit-notes', (c) => {
    const invoice = find(c);
    const { amount, reason } = c.fresh<{ amount: number; reason: string }>(invoice);
    c.save('Added a credit note', invoice.number, creditInvoice(invoice.id, amount, reason));
    const detail = invoiceDetail(c, find(c));
    return ok(detail, `${detail.creditNotes[detail.creditNotes.length - 1]?.number} added.`);
  }],

  ['GET', '/receipts', (c) => {
    const rows = receipts(c).filter((t) => holds(`${t.receiptNo} ${t.counterparty} ${t.externalRef}`, c.q.get('q'))).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    const part = page(rows, c.q);
    return ok({ receipts: part.rows.map((t) => receiptOut(c, t)), next: part.next } satisfies Api.ReceiptsPage, 'Receipts');
  }],
  ['GET', '/receipts/:id', (c) => {
    const receipt = receiptOut(c, found(receipts(c).find((t) => t.id === c.params.id), 'receipt'));
    return ok(receipt, receipt.receiptNo);
  }],
];
