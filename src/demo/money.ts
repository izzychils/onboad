import type * as Api from '../types/api';
import type { Account, BankRow, ExpenseRequest, TenantData, Transaction } from '../types/workspace';
import { approveTx, linkRow, nextNumber, postTx, rejectTx, reverseTx, saveTx, submitTx } from '../lib/actions';
import { ACC, balances, bankBalance, buildLedger, invoiceState, paidByInvoice, postingProblems, type LedgerLine } from '../lib/finance';
import { addDays, localDate, money, patch, quarterOf, today, uid } from '../lib/format';
import { found, holds, isLive, no, ok, once, page, type OrgCall, type Route } from './kernel';
import { versionOf } from './store';

/* Accounts, transactions and the ledger. */

/** Read many times between two changes, and never changed itself. */
const ledgers = new WeakMap<TenantData, LedgerLine[]>();
export const ledgerOf = (data: TenantData): LedgerLine[] => {
  const known = ledgers.get(data);
  if (known) return known;
  const lines = buildLedger(data);
  ledgers.set(data, lines);
  return lines;
};

const payments = new WeakMap<Transaction[], Map<string, number>>();
export const paidOf = (data: TenantData): Map<string, number> => {
  const known = payments.get(data.transactions);
  if (known) return known;
  const paid = paidByInvoice(data.transactions);
  payments.set(data.transactions, paid);
  return paid;
};

/** The accounts Onboad fills in by itself. */
const ROLE: Record<string, string> = {
  [ACC.receivable]: 'customers_owe', [ACC.deferred]: 'paid_in_advance', [ACC.payrollDue]: 'staff_pay_owed', [ACC.deductionsDue]: 'payroll_deductions_owed', [ACC.tax]: 'vat_to_pay', [ACC.opening]: 'opening_equity', [ACC.refunds]: 'refunds',
};
const FIXED = new Set<string>([ACC.receivable, ACC.deferred, ACC.payrollDue, ACC.opening]);

export const accountOut = (c: OrgCall, a: Account): Api.Account => {
  const figures = c.can('ledger.view') && c.me.unitIds === 'all';
  const inNaira = figures ? balances(ledgerOf(c.data), c.data.accounts, (l) => l.accountId === a.id).get(a.id) ?? 0 : 0;
  return {
    id: a.id, code: a.code, name: a.name, type: a.type, group: a.group, currency: a.currency ?? 'NGN', isBank: a.isBank ?? false, systemRole: ROLE[a.id] ?? null, canChoose: !a.isBank && !FIXED.has(a.id) && a.active !== false, active: a.active !== false, version: versionOf(a),
    ...(figures ? { opening: a.opening ?? 0, openingRate: a.openingRate ?? null, balance: a.isBank ? bankBalance(c.data, a.id) : inNaira, balanceInNaira: inNaira } : {}),
  };
};

const waits = (tx: Transaction) => tx.status === 'draft' || tx.status === 'submitted' || tx.status === 'approved' || tx.status === 'rejected';
const inNaira = (tx: Transaction) => Math.round(tx.amount * (tx.fxRate ?? 1));

export const txOut = (c: OrgCall, tx: Transaction): Api.Transaction => ({
  id: tx.id, ref: tx.ref, kind: tx.kind, status: tx.status, occurredAt: tx.occurredAt, postingDate: tx.postingDate, amount: tx.amount, currency: tx.currency, fxRate: tx.fxRate, fxSource: tx.fxSource ?? '', baseAmount: tx.fxRate === null ? null : inNaira(tx),
  bankAccountId: tx.bankAccountId, toAccountId: tx.toAccountId ?? null, channel: tx.channel, externalRef: tx.externalRef, customerId: tx.customerId ?? null, counterparty: tx.counterparty, memo: tx.memo, evidence: tx.evidence, reason: tx.reason ?? '',
  splits: tx.splits.map((s) => ({ accountId: s.accountId, unitId: s.unitId, activityId: s.activityId ?? null, amount: s.amount, note: s.note ?? '' })), allocations: tx.allocations, createdBy: tx.createdBy, approvedBy: tx.approvedBy ?? null, receiptNo: tx.receiptNo ?? null,
  expenseId: tx.expenseId ?? null, recurringId: tx.recurringId ?? null, reversalOf: tx.reversalOf ?? null, reversedBy: tx.reversedBy ?? null, reversalWaiting: c.data.transactions.find((t) => t.reversalOf === tx.id && waits(t))?.id ?? null,
  needsApproval: waits(tx) && tx.status !== 'approved' && inNaira(tx) > c.data.org.approvalThreshold, version: versionOf(tx),
});

const txDetail = (c: OrgCall, id: string): Api.TransactionDetail => {
  const tx = found(c.view.transactions.find((t) => t.id === id), 'transaction');
  return {
    ...txOut(c, tx),
    problems: waits(tx) ? postingProblems(tx, c.data) : [],
    entry: ledgerOf(c.data).filter((l) => l.entryId === tx.id).map(({ accountId, unitId, debit, credit }) => ({ accountId, unitId, debit, credit })),
    history: tx.history,
  };
};

interface TxBody {
  kind: Transaction['kind'];
  occurredAt: string;
  postingDate?: string;
  amount: number;
  fxRate?: number | string | null;
  fxSource?: string;
  bankAccountId: string;
  toAccountId?: string | null;
  channel?: Transaction['channel'];
  externalRef?: string;
  customerId?: string | null;
  counterparty?: string;
  splits?: Api.Split[];
  allocations?: Api.Allocation[];
  memo?: string;
  evidence?: string[];
  then?: 'draft' | 'submit' | 'post';
  forBankRow?: string;
  forExpense?: string;
  forRecurring?: string;
}

const draftOf = (c: OrgCall, body: Partial<TxBody>, old?: Transaction): Transaction => {
  const { data } = c;
  const { then: _then, forBankRow: _row, forExpense, forRecurring, splits, customerId, toAccountId, fxRate, ...plain } = body;
  const base: Transaction = old ?? {
    id: '', ref: '', kind: 'payment', status: 'draft', occurredAt: c.now, postingDate: today(), amount: 0, currency: 'NGN', fxRate: 1, bankAccountId: '', channel: 'Bank transfer', externalRef: '', counterparty: '', splits: [], allocations: [], evidence: [], memo: '', createdBy: c.me.id, history: [],
  };
  const tx: Transaction = { ...base, ...plain };
  if (customerId !== undefined) tx.customerId = customerId ?? undefined;
  if (toAccountId !== undefined) tx.toAccountId = toAccountId ?? undefined;
  if (splits) tx.splits = splits.map((s) => ({ ...s, activityId: s.activityId ?? undefined }));
  if (forExpense) tx.expenseId = forExpense;
  if (forRecurring) tx.recurringId = forRecurring;
  if (body.occurredAt && !body.postingDate) tx.postingDate = localDate(body.occurredAt);
  const bank = data.accounts.find((a) => a.id === tx.bankAccountId && a.isBank);
  if (!bank) throw no(422, 'invalid', 'Choose the account the money went through.', 'bankAccountId');
  tx.currency = bank.currency ?? 'NGN';
  if (tx.currency === 'NGN') tx.fxRate = 1;
  else if (fxRate !== undefined) tx.fxRate = Number(fxRate) || null;
  else if (!old) tx.fxRate = null;
  const first = data.invoices.find((i) => i.id === tx.allocations[0]?.invoiceId);
  if (first) tx.customerId = first.customerId;
  if (!tx.counterparty) tx.counterparty = tx.kind === 'transfer' ? 'Own accounts' : data.customers.find((x) => x.id === tx.customerId)?.name ?? '';
  if (tx.kind === 'transfer' && c.me.unitIds !== 'all') throw no(403, 'not_allowed', 'Only someone who can see every unit can move money between accounts.', 'kind');
  return tx;
};

const nextDue = (cadence: string, from: string): string => {
  const months = cadence === 'Yearly' ? 12 : cadence === 'Quarterly' ? 3 : 1;
  const [y, m, d] = from.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
};

type Context = Parameters<ReturnType<typeof postTx>>[1];

/** Posting, with everything that belongs to it: invoices, requests, regular costs and reversals. */
const post = (data: TenantData, context: Context, id: string): TenantData => {
  const tx = found(data.transactions.find((t) => t.id === id), 'transaction');
  if (isLive(tx)) throw no(409, 'wrong_status', 'This one is already in the books, or cannot be posted.');
  if (tx.kind === 'receipt') {
    const paid = paidOf(data);
    for (const a of tx.allocations) {
      const invoice = found(data.invoices.find((i) => i.id === a.invoiceId), 'invoice');
      const { outstanding } = invoiceState(invoice, paid);
      if (invoice.status !== 'issued') throw no(409, 'wrong_status', `${invoice.number} is not an issued invoice any more.`);
      if (a.amount > outstanding) throw no(409, 'too_much', `${invoice.number} only owes ${money(outstanding, invoice.currency)}.`, 'allocations');
    }
  }
  const request = tx.kind === 'payment' ? data.expenseRequests.find((r) => r.id === tx.expenseId) : undefined;
  if (request && request.status !== 'approved') throw no(409, 'wrong_status', 'This request is not waiting for a payment.');
  if (request && inNaira(tx) > request.amount) throw no(409, 'too_much', `Only ${money(request.amount)} was approved. Ask again for the higher amount.`, 'amount');

  let next = postTx(id)(data, context);
  if (request) next = { ...next, expenseRequests: patch<ExpenseRequest>(next.expenseRequests, request.id, { status: 'paid', txId: id }) };
  const regular = data.recurring.find((r) => r.id === tx.recurringId);
  if (regular && tx.kind === 'payment') next = { ...next, recurring: patch(next.recurring, regular.id, { nextDue: nextDue(regular.cadence, regular.nextDue) }) };
  if (tx.kind === 'reversal' && tx.reversalOf) next = undo(next, tx.reversalOf, tx.id, tx.reason ?? '');
  return next;
};

/** What opens again when a payment is taken back. */
const undo = (data: TenantData, originalId: string, reversalId: string, reason: string): TenantData => ({
  ...data,
  transactions: patch<Transaction>(data.transactions, originalId, { status: 'reversed', reversedBy: reversalId, reason }),
  bankRows: data.bankRows.map((row): BankRow => (row.txIds.includes(originalId) ? { ...row, status: 'unmatched', txIds: [] } : row)),
  expenseRequests: data.expenseRequests.map((r): ExpenseRequest => (r.txId === originalId ? { ...r, status: 'approved', txId: undefined } : r)),
});

const SAID = { draft: 'Draft saved.', submit: 'Sent for approval.', post: 'Posted to the ledger.' };

const saveBody = (c: OrgCall, body: Partial<TxBody>, old?: Transaction) => {
  const step = body.then ?? 'draft';
  if (body.forBankRow && step !== 'post') throw no(422, 'invalid', 'Post it to the ledger to match it to the bank line.', 'then');
  const draft = draftOf(c, body, old);
  const known = new Set(c.data.transactions.map((t) => t.id));
  let id = old?.id ?? '';
  c.save(step === 'draft' ? 'Saved a draft transaction' : 'Recorded a transaction', `${draft.counterparty}, ${money(draft.amount, draft.currency)}`, (data, context) => {
    let next = saveTx(draft, 'draft')(data, context);
    id = old?.id ?? next.transactions.find((t) => !known.has(t.id))?.id ?? '';
    if (step === 'submit') next = submitTx(id)(next, context);
    if (step === 'post') next = post(next, context, id);
    if (body.forBankRow) next = linkRow(body.forBankRow, [id])(next, context);
    return next;
  });
  return ok(txOut(c, found(c.data.transactions.find((t) => t.id === id), 'transaction')), SAID[step]);
};

const txIn = (c: OrgCall) => found(c.view.transactions.find((t) => t.id === c.params.id), 'transaction');
const label = (tx: Transaction) => `${tx.ref}, ${tx.counterparty}`;

export const moneyRoutes: Array<Route<OrgCall>> = [
  // The real backend refuses roles without ledger.view or settings.manage. Here
  // everyone gets the names, never the figures, because everyone may ask for an
  // expense and that needs a category.
  ['GET', '/accounts', (c) => {
    return ok(c.data.accounts.map((a) => accountOut(c, a)).sort((a, b) => a.code.localeCompare(b.code)), 'Accounts');
  }],
  ['POST', '/accounts', (c) => {
    c.need('settings.manage', 'Your role cannot add accounts.');
    const body = c.body as Omit<Api.Account, 'openingRate'> & { openingRate?: number };
    if (c.data.accounts.some((a) => a.code === body.code)) throw no(409, 'code_taken', `${body.code} is already used by another account.`, 'code');
    if (body.isBank && body.type !== 'asset') throw no(422, 'invalid', 'An account that holds money is an asset.', 'type');
    if (body.currency !== 'NGN' && !body.isBank) throw no(422, 'invalid', 'Only accounts that hold money can be in another currency.', 'currency');
    if (body.currency !== 'NGN' && !body.openingRate) throw no(422, 'invalid', `Add the naira rate for one ${body.currency} on that day.`, 'openingRate');
    const made: Account = { id: uid('a'), code: body.code, name: body.name.trim(), type: body.type, group: (body.group || 'Balance sheet') as Account['group'], currency: body.currency ?? 'NGN', isBank: body.isBank, opening: body.opening ?? 0, openingRate: body.openingRate, active: true };
    c.save('Added an account', made.name, (data) => ({ ...data, accounts: [...data.accounts, made] }));
    return ok(accountOut(c, made), `${made.name} is added.`);
  }],
  ['PATCH', '/accounts/:id', (c) => {
    c.need('settings.manage', 'Your role cannot change accounts.');
    const account = found(c.data.accounts.find((a) => a.id === c.params.id), 'account');
    const body = c.fresh<Partial<Account>>(account);
    if (body.code && c.data.accounts.some((a) => a.id !== account.id && a.code === body.code)) throw no(409, 'code_taken', `${body.code} is already used by another account.`, 'code');
    if (body.active === false && ROLE[account.id]) throw no(409, 'conflict', `Onboad uses ${account.name} itself, so it stays on.`, 'active');
    if (body.active === false && account.isBank && bankBalance(c.data, account.id) !== 0) throw no(409, 'conflict', `${account.name} still has money in it. Move it out first.`, 'active');
    if (body.opening !== undefined && !account.isBank) throw no(422, 'invalid', 'Only accounts that hold money have an opening balance.', 'opening');
    c.save('Changed an account', account.name, (data) => ({ ...data, accounts: patch(data.accounts, account.id, { ...body, ...(body.openingRate !== undefined ? { openingRate: Number(body.openingRate) } : {}) }) }));
    return ok(accountOut(c, found(c.data.accounts.find((a) => a.id === account.id), 'account')), 'Account saved.');
  }],

  ['GET', '/transactions', (c) => {
    c.need('ledger.view', 'Your role cannot see transactions.');
    const { q, view } = c;
    const unitOf = new Map(view.invoices.map((i) => [i.id, i.unitId]));
    const scoped = view.transactions.filter((t) => (!q.get('quarter') || quarterOf(t.postingDate) === q.get('quarter')) && (!q.get('currency') || t.currency === q.get('currency')) && (!q.get('account') || t.bankAccountId === q.get('account') || t.toAccountId === q.get('account'))
      && (!q.get('unit') || t.splits.some((s) => s.unitId === q.get('unit')) || t.allocations.some((a) => unitOf.get(a.invoiceId) === q.get('unit'))));
    const status = q.get('status');
    const rows = scoped
      .filter((t) => (!status || (status === 'waiting' ? waits(t) : t.status === status)) && (!q.get('kind') || t.kind === q.get('kind')) && holds(`${t.ref} ${t.counterparty} ${t.memo} ${t.externalRef} ${t.receiptNo ?? ''}`, q.get('q')))
      .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.ref.localeCompare(a.ref));
    const live = scoped.filter((t) => t.status === 'posted' || t.status === 'reconciled');
    const sum = (kind: Transaction['kind']) => live.filter((t) => t.kind === kind).reduce((n, t) => n + inNaira(t), 0);
    const count = (kind: Transaction['kind']) => live.filter((t) => t.kind === kind).length;
    const part = page(rows, q);
    return ok({
      transactions: part.rows.map((t) => txOut(c, t)),
      summary: q.get('next') ? null : { moneyIn: sum('receipt'), receipts: count('receipt'), moneyOut: sum('payment'), payments: count('payment'), unfinished: scoped.filter(waits).length, posted: live.length, matched: live.filter((t) => t.status === 'reconciled').length },
      next: part.next,
    } satisfies Api.TransactionsPage, 'Transactions');
  }],
  ['POST', '/transactions', (c) => once(c, () => {
    c.need('finance.record', 'Your role cannot record transactions.');
    return saveBody(c, c.body as TxBody);
  })],
  ['GET', '/transactions/:id', (c) => {
    c.need('ledger.view', 'Your role cannot see transactions.');
    const detail = txDetail(c, c.params.id);
    return ok(detail, detail.ref);
  }],
  ['PATCH', '/transactions/:id', (c) => {
    c.need('finance.record', 'Your role cannot change transactions.');
    const old = txIn(c);
    return saveBody(c, c.fresh<Partial<TxBody>>(old), old);
  }],
  ['POST', '/transactions/:id/submit', (c) => {
    c.need('finance.record', 'Your role cannot record transactions.');
    const tx = txIn(c);
    c.fresh(tx);
    if (tx.status !== 'draft' && tx.status !== 'rejected') throw no(409, 'wrong_status', 'Only a draft, or one that was sent back, can be sent for approval.');
    c.save('Submitted a transaction', label(tx), submitTx(tx.id));
    return ok(txOut(c, txIn(c)), 'Sent for approval.');
  }],
  ['POST', '/transactions/:id/approve', (c) => {
    const tx = txIn(c);
    c.fresh(tx);
    c.save('Approved a transaction', label(tx), approveTx(tx.id));
    return ok(txOut(c, txIn(c)), 'Approved.');
  }],
  ['POST', '/transactions/:id/reject', (c) => {
    const tx = txIn(c);
    const { reason } = c.fresh<{ reason: string }>(tx);
    if (tx.status !== 'submitted' && tx.status !== 'approved') throw no(409, 'wrong_status', 'Only a submitted transaction can be sent back.');
    c.save('Sent back a transaction', label(tx), rejectTx(tx.id, reason));
    return ok(txOut(c, txIn(c)), 'Sent back.');
  }],
  ['POST', '/transactions/:id/post', (c) => {
    c.need('finance.record', 'Your role cannot post to the ledger.');
    const tx = txIn(c);
    c.fresh(tx);
    c.save('Posted a transaction', label(tx), (data, context) => post(data, context, tx.id));
    return ok(txOut(c, txIn(c)), 'Posted to the ledger.');
  }],
  ['POST', '/transactions/:id/reverse', (c) => {
    c.need('finance.record', 'Your role cannot reverse transactions.');
    const tx = txIn(c);
    const { reason } = c.fresh<{ reason: string }>(tx);
    if (tx.kind === 'reversal') throw no(409, 'wrong_status', 'This already cancels another transaction. Record a new one instead.');
    const waiting = c.data.transactions.find((t) => t.reversalOf === tx.id && waits(t));
    if (waiting) throw no(409, 'wrong_status', `${waiting.ref} is already waiting to reverse this one.`);
    if (inNaira(tx) <= c.data.org.approvalThreshold) {
      c.save('Reversed a transaction', label(tx), (data, context) => {
        const next = reverseTx(tx.id, reason)(data, context);
        return undo(next, tx.id, found(next.transactions.find((t) => t.reversalOf === tx.id), 'transaction').id, reason);
      });
      return ok(txOut(c, found(c.data.transactions.find((t) => t.reversalOf === tx.id && !waits(t)), 'transaction')), 'Reversed. Both entries are kept.');
    }
    if (tx.status !== 'posted' && tx.status !== 'reconciled') throw no(409, 'wrong_status', 'Only a posted transaction can be reversed.');
    // Above the limit, taking money back needs a second person too.
    const made: Transaction = {
      ...tx, id: uid('tx'), version: 1, ref: nextNumber('TX-', c.data.transactions.map((t) => t.ref)), kind: 'reversal', status: 'submitted', occurredAt: c.now, postingDate: today(), memo: `Reversal of ${tx.ref}: ${reason}`, reason, reversalOf: tx.id, receiptNo: undefined,
      approvedBy: undefined, createdBy: c.me.id, evidence: [], expenseId: undefined, recurringId: undefined, history: [{ at: c.now, by: c.me.id, text: `Asked to reverse ${tx.ref}` }],
    };
    c.save('Asked to reverse a transaction', label(tx), (data) => ({ ...data, transactions: [made, ...data.transactions] }));
    return ok(txOut(c, made), 'Sent for approval. The original stays until someone approves.');
  }],

  ['GET', '/ledger/lines', (c) => {
    c.need('ledger.view', 'Your role cannot see the ledger.');
    const { q, me } = c;
    const seen = new Map<string, number>();
    const lines = ledgerOf(c.data).map((l) => { const lineNo = (seen.get(l.entryId) ?? 0) + 1; seen.set(l.entryId, lineNo); return { ...l, lineNo }; });
    const rows = lines
      .filter((l) => (me.unitIds === 'all' || me.unitIds.includes(l.unitId)) && (!q.get('account') || l.accountId === q.get('account')) && (!q.get('unit') || l.unitId === q.get('unit')) && (!q.get('source') || l.sourceId === q.get('source')) && l.date >= (q.get('from') ?? '') && l.date <= (q.get('to') ?? addDays(today(), 3650)))
      .sort((a, b) => b.date.localeCompare(a.date) || a.entryId.localeCompare(b.entryId) || a.lineNo - b.lineNo);
    const part = page(rows, q);
    return ok({
      lines: part.rows.map(({ entryId, lineNo, date, source, sourceId, memo, accountId, unitId, debit, credit }) => ({ entryId, lineNo, date, source, sourceId, memo, accountId, unitId, debit, credit, currency: null, foreignAmount: null })),
      totals: { debit: rows.reduce((n, l) => n + l.debit, 0), credit: rows.reduce((n, l) => n + l.credit, 0) },
      next: part.next,
    } satisfies Api.LedgerPage, 'Ledger');
  }],
];
