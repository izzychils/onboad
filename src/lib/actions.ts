import type { ActionContext } from '../context/SampleContext';
import { ActionError } from './api/client';
import type { ExpenseRequest, ForwardedSnapshot, HistoryItem, ID, Invoice, Message, PayrollPayment, TaskStatus, TenantData, Transaction, WorkTask } from '../types/workspace';
import { invoiceState, paidByInvoice, payDue, postingProblems, signedAmount } from './finance';
import { localDate, money, patch, quarterOf, today, uid } from './format';

/**
 * Changes that carry a business rule. Screens call these through `act`, so the
 * same refusal applies whether someone clicks on Home, a board or a detail page.
 */

type Change = (data: TenantData, context: ActionContext) => TenantData;

const entry = (context: ActionContext, text: string): HistoryItem => ({ at: context.now, by: context.me.id, text });
const nameOf = (data: TenantData, id?: ID) => data.members.find((m) => m.id === id)?.name ?? 'someone else';

export const notify = (data: TenantData, context: ActionContext, to: ID | undefined, title: string, body: string, link: string): TenantData =>
  !to || to === context.me.id
    ? data
    : { ...data, notifications: [{ id: uid('n'), to, title, body, at: context.now, read: false, link }, ...data.notifications] };

/* ------------------------------------------------------------------- tasks */

export const openSteps = (task: WorkTask, tasks: WorkTask[]): WorkTask[] =>
  tasks.filter((other) => task.dependsOn.includes(other.id) && other.status !== 'Done');

export const moveTask = (id: ID, status: TaskStatus, reason = ''): Change => (data, context) => {
  const task = data.tasks.find((t) => t.id === id);
  if (!task || task.status === status) return data;
  const { me } = context;
  const waiting = openSteps(task, data.tasks);
  if (waiting.length && (status === 'Doing' || status === 'Review' || status === 'Done')) {
    throw new ActionError(`Finish "${waiting[0].title}" first. This task depends on it.`);
  }
  if (status === 'Done') {
    if (task.acceptance.some((item) => !item.done)) throw new ActionError('Tick every acceptance item before you finish this task.');
    if (task.reviewerId && task.reviewerId !== me.id && me.accessRole !== 'owner') {
      throw new ActionError(`${nameOf(data, task.reviewerId)} reviews this one. Move it to Review instead.`);
    }
  }
  if (task.status === 'Done' && !reason) throw new ActionError('Say why this task is being reopened.');
  const text = task.status === 'Done' ? `Reopened: ${reason}` : status === 'Blocked' && reason ? `Blocked: ${reason}` : `Moved to ${status}`;
  const next = {
    ...data,
    tasks: patch(data.tasks, id, { status, completedAt: status === 'Done' ? context.now : undefined, history: [...task.history, entry(context, text)] }),
  };
  if (status === 'Review') return notify(next, context, task.reviewerId, `Review: ${task.title}`, `${me.name} says it is ready.`, `work/tasks?open=${id}`);
  if (status === 'Done') return notify(next, context, task.createdBy, `Done: ${task.title}`, `${me.name} finished it.`, `work/tasks?open=${id}`);
  return next;
};

/* ------------------------------------------------------------ transactions */

export const baseAmount = (tx: Transaction) => Math.round(tx.amount * (tx.fxRate ?? 1));

export const needsApproval = (tx: Transaction, data: TenantData) => baseAmount(tx) > data.org.approvalThreshold;

const findTx = (data: TenantData, id: ID) => {
  const tx = data.transactions.find((t) => t.id === id);
  if (!tx) throw new ActionError('That transaction is no longer here.');
  return tx;
};

const setTx = (data: TenantData, context: ActionContext, tx: Transaction, change: Partial<Transaction>, text: string): TenantData => ({
  ...data,
  transactions: patch(data.transactions, tx.id, { ...change, history: [...tx.history, entry(context, text)] }),
});

export const submitTx = (id: ID): Change => (data, context) => {
  const tx = findTx(data, id);
  const [problem] = postingProblems(tx, data);
  if (problem) throw new ActionError(problem);
  return setTx(data, context, tx, { status: 'submitted' }, 'Submitted for approval');
};

export const approveTx = (id: ID): Change => (data, context) => {
  const tx = findTx(data, id);
  if (!context.can('finance.approve')) throw new ActionError('Your role cannot approve payments.');
  if (tx.status !== 'submitted') throw new ActionError('Only a submitted transaction can be approved.');
  if (tx.createdBy === context.me.id && needsApproval(tx, data)) {
    throw new ActionError(`You recorded this one. Anything above ${money(data.org.approvalThreshold)} needs a second person.`);
  }
  const next = setTx(data, context, tx, { status: 'approved', approvedBy: context.me.id }, 'Approved');
  return notify(next, context, tx.createdBy, `Approved: ${tx.ref}`, `${tx.counterparty}, ${money(tx.amount, tx.currency)}`, `finance/transactions?open=${id}`);
};

export const rejectTx = (id: ID, reason: string): Change => (data, context) => {
  const tx = findTx(data, id);
  if (!context.can('finance.approve')) throw new ActionError('Your role cannot reject payments.');
  const next = setTx(data, context, tx, { status: 'rejected', reason }, `Sent back: ${reason}`);
  return notify(next, context, tx.createdBy, `Sent back: ${tx.ref}`, reason, `finance/transactions?open=${id}`);
};

export const postTx = (id: ID): Change => (data, context) => {
  const tx = findTx(data, id);
  if (!context.can('finance.record')) throw new ActionError('Your role cannot post to the ledger.');
  if (needsApproval(tx, data) && tx.status !== 'approved') {
    throw new ActionError(`This is above ${money(data.org.approvalThreshold)}, so a second person has to approve it first.`);
  }
  const [problem] = postingProblems(tx, data);
  if (problem) throw new ActionError(problem);
  const receiptNo = tx.kind === 'receipt' && !tx.receiptNo ? nextNumber('RCT-', data.transactions.map((t) => t.receiptNo ?? '')) : tx.receiptNo;
  return setTx(data, context, tx, { status: 'posted', receiptNo }, 'Posted to the ledger');
};

/** Posted money is never edited or deleted. A mirror entry cancels it. */
export const reverseTx = (id: ID, reason: string): Change => (data, context) => {
  const tx = findTx(data, id);
  if (!context.can('finance.record')) throw new ActionError('Your role cannot reverse transactions.');
  if (tx.status !== 'posted' && tx.status !== 'reconciled') throw new ActionError('Only a posted transaction can be reversed.');
  if (data.org.closedQuarters.includes(quarterOf(today()))) throw new ActionError('The current quarter is closed.');
  const reversal: Transaction = {
    ...tx, id: uid('tx'), ref: nextNumber('TX-', data.transactions.map((t) => t.ref)), kind: 'reversal', status: 'posted', occurredAt: context.now, postingDate: today(),
    memo: `Reversal of ${tx.ref}: ${reason}`, reason, reversalOf: tx.id, receiptNo: undefined, createdBy: context.me.id, evidence: [], history: [entry(context, `Reverses ${tx.ref}`)],
  };
  const next = setTx(data, context, tx, { status: 'reversed', reversedBy: reversal.id, reason }, `Reversed: ${reason}`);
  return {
    ...next,
    transactions: [reversal, ...next.transactions],
    bankRows: next.bankRows.map((row) => (row.txIds.includes(id) ? { ...row, status: 'unmatched', txIds: row.txIds.filter((x) => x !== id) } : row)),
  };
};

/** TX-0042 -> TX-0043, keeping the width. */
export const nextNumber = (prefix: string, used: string[], digits = 4): string => {
  const numbers = used.filter((text) => text.startsWith(prefix)).map((text) => Number(text.slice(prefix.length).replace(/\D/g, '')) || 0);
  return `${prefix}${String(Math.max(0, ...numbers) + 1).padStart(digits, '0')}`;
};

/** `post` skips the queue, and is refused for anything above the limit. */
export const saveTx = (draft: Transaction, step: 'draft' | 'submit' | 'post', after?: (data: TenantData, id: ID) => TenantData): Change => (data, context) => {
  if (!context.can('finance.record')) throw new ActionError('Your role cannot record transactions.');
  if (draft.amount <= 0) throw new ActionError('Enter an amount above zero.');
  if (!draft.counterparty.trim()) throw new ActionError('Say who paid you or who you paid.');
  if (localDate(draft.occurredAt) > today()) throw new ActionError('Record money after it has moved, not before.');
  const ref = draft.externalRef.trim().toUpperCase();
  const twin = ref && data.transactions.find((t) => t.id !== draft.id && t.kind === draft.kind && t.status !== 'reversed' && t.externalRef.toUpperCase() === ref && t.amount === draft.amount);
  if (twin) throw new ActionError(`${twin.ref} already has this reference and amount.`);
  const old = data.transactions.find((t) => t.id === draft.id);
  if (old && old.status !== 'draft' && old.status !== 'rejected') throw new ActionError('This one is past editing. Reverse it instead.');
  const saved: Transaction = {
    ...draft, id: old?.id ?? uid('tx'), ref: old?.ref ?? nextNumber('TX-', data.transactions.map((t) => t.ref)), status: 'draft', createdBy: old?.createdBy ?? context.me.id, approvedBy: undefined, reason: undefined,
    history: [...(old?.history ?? []), entry(context, old ? 'Edited' : 'Recorded')],
  };
  let next: TenantData = { ...data, transactions: old ? patch(data.transactions, old.id, saved) : [saved, ...data.transactions] };
  if (step === 'submit') next = submitTx(saved.id)(next, context);
  if (step === 'post') next = postTx(saved.id)(next, context);
  return after ? after(next, saved.id) : next;
};

/* ----------------------------------------------------------- bank matching */

export const linkRow = (rowId: ID, txIds: ID[]): Change => (data, context) => {
  const row = data.bankRows.find((r) => r.id === rowId);
  if (!row) return data;
  if (!context.can('finance.record')) throw new ActionError('Your role cannot match bank lines.');
  const picked = data.transactions.filter((t) => txIds.includes(t.id));
  const gap = row.amount - picked.reduce((sum, t) => sum + signedAmount(t, row.accountId), 0);
  if (gap) throw new ActionError(`These are ${money(Math.abs(gap))} apart. A match has to be exact.`);
  if (picked.some((t) => t.status !== 'posted' && t.status !== 'reconciled')) throw new ActionError('Post the transaction before you match it.');
  return {
    ...data,
    bankRows: patch(data.bankRows, rowId, { status: 'matched', txIds }),
    transactions: data.transactions.map((t) => (txIds.includes(t.id) ? { ...t, status: 'reconciled', history: [...t.history, entry(context, 'Matched to the bank statement')] } : t)),
  };
};

export const unlinkRow = (rowId: ID): Change => (data, context) => {
  const row = data.bankRows.find((r) => r.id === rowId);
  if (!row) return data;
  if (!context.can('finance.record')) throw new ActionError('Your role cannot change bank matches.');
  const elsewhere = new Set(data.bankRows.filter((r) => r.id !== rowId).flatMap((r) => r.txIds));
  return {
    ...data,
    bankRows: patch(data.bankRows, rowId, { status: 'unmatched', txIds: [], payrollRunId: undefined, reason: undefined }),
    transactions: data.transactions.map((t) => (row.txIds.includes(t.id) && !elsewhere.has(t.id) ? { ...t, status: 'posted', history: [...t.history, entry(context, 'Bank match removed')] } : t)),
  };
};

export const excludeRow = (rowId: ID, reason: string): Change => (data, context) => {
  if (!context.can('finance.record')) throw new ActionError('Your role cannot exclude bank lines.');
  return { ...data, bankRows: patch(data.bankRows, rowId, { status: 'excluded', reason }) };
};

/* ---------------------------------------------------------------- invoices */

const findInvoice = (data: TenantData, context: ActionContext, id: ID) => {
  const invoice = data.invoices.find((i) => i.id === id);
  if (!invoice) throw new ActionError('That invoice is no longer here.');
  if (!context.can('invoice.manage')) throw new ActionError('Your role cannot change invoices.');
  return invoice;
};
const setInvoice = (data: TenantData, context: ActionContext, invoice: Invoice, change: Partial<Invoice>, text: string): TenantData => ({
  ...data, invoices: patch(data.invoices, invoice.id, { ...change, history: [...invoice.history, entry(context, text)] }),
});

/** The next number for a unit and year, such as SP-2026-031. Never reused. */
export const invoiceNumber = (data: TenantData, unitId: ID, issueDate: string): string => {
  const prefix = `${data.units.find((u) => u.id === unitId)?.invoicePrefix ?? 'INV'}-${issueDate.slice(0, 4)}-`;
  const used = data.invoices.filter((i) => i.number.startsWith(prefix)).map((i) => Number(i.number.slice(prefix.length)) || 0);
  return prefix + String(Math.max(0, ...used) + 1).padStart(3, '0');
};

export const saveInvoice = (draft: Invoice): Change => (data, context) => {
  if (!context.can('invoice.manage')) throw new ActionError('Your role cannot create invoices.');
  if (!draft.customerId) throw new ActionError('Choose a customer.');
  if (draft.dueDate < draft.issueDate) throw new ActionError('The due date is before the invoice date.');
  if (!draft.lines.length || draft.lines.some((l) => !l.description.trim() || l.qty <= 0 || l.unitPrice <= 0)) throw new ActionError('Every line needs a description, a quantity and a price.');
  if (draft.lines.some((l) => l.discountPct < 0 || l.discountPct > 100 || l.taxPct < 0 || l.taxPct > 100)) throw new ActionError('Discount and tax must be between 0 and 100%.');
  if (draft.recognition === 'term' && (!draft.termStart || !draft.termEnd || draft.termEnd < draft.termStart)) throw new ActionError('Enter when the term starts and ends.');
  const old = data.invoices.find((i) => i.id === draft.id);
  if (old && old.status !== 'draft') throw new ActionError('Only a draft can be edited. Void it, or add a credit note.');
  if (old) return setInvoice(data, context, old, { ...draft, number: old.unitId === draft.unitId ? old.number : invoiceNumber(data, draft.unitId, draft.issueDate) }, 'Draft edited');
  const saved: Invoice = { ...draft, id: draft.id || uid('inv'), number: invoiceNumber(data, draft.unitId, draft.issueDate), status: 'draft', createdBy: context.me.id, history: [entry(context, 'Draft created')] };
  return { ...data, invoices: [saved, ...data.invoices] };
};

export const issueInvoice = (id: ID): Change => (data, context) => {
  const invoice = findInvoice(data, context, id);
  if (invoice.status !== 'draft' && invoice.status !== 'approved') throw new ActionError(`${invoice.number} is already issued.`);
  if (data.org.closedQuarters.includes(quarterOf(invoice.issueDate))) throw new ActionError('That quarter is closed. Change the invoice date first.');
  return setInvoice(data, context, invoice, { status: 'issued', approvedBy: context.me.id }, 'Issued to the customer');
};

export const voidInvoice = (id: ID, reason: string): Change => (data, context) => {
  const invoice = findInvoice(data, context, id);
  if ((paidByInvoice(data.transactions).get(id) ?? 0) !== 0) throw new ActionError('This invoice has payments. Reverse them first, or add a credit note.');
  return setInvoice(data, context, invoice, { status: 'void', voidReason: reason }, `Voided: ${reason}`);
};

export const creditInvoice = (id: ID, amount: number, reason: string): Change => (data, context) => {
  const invoice = findInvoice(data, context, id);
  const { outstanding } = invoiceState(invoice, paidByInvoice(data.transactions));
  if (amount <= 0) throw new ActionError('Enter an amount above zero.');
  if (amount > outstanding) throw new ActionError(`Only ${money(outstanding, invoice.currency)} is still owed.`);
  if (reason.trim().length < 3) throw new ActionError('Say why the customer gets this credit.');
  const number = nextNumber('CN-', data.invoices.flatMap((i) => i.creditNotes.map((n) => n.number)));
  return setInvoice(data, context, invoice, { creditNotes: [...invoice.creditNotes, { id: uid('cn'), number, amount, date: today(), reason: reason.trim() }] }, `Credit note ${number}: ${reason.trim()}`);
};

/* -------------------------------------------------------- expense requests */

export const decideExpense = (id: ID, approve: boolean, reason = ''): Change => (data, context) => {
  const request = data.expenseRequests.find((r) => r.id === id);
  if (!request) return data;
  if (!context.can('budget.manage') && !context.can('finance.approve')) throw new ActionError('Your role cannot decide expense requests.');
  if (request.requestedBy === context.me.id) throw new ActionError('Someone else has to decide your own request.');
  const change: Partial<ExpenseRequest> = { status: approve ? 'approved' : 'rejected', decidedBy: context.me.id };
  const next = { ...data, expenseRequests: patch(data.expenseRequests, id, change) };
  return notify(next, context, request.requestedBy, `${approve ? 'Approved' : 'Not approved'}: ${request.title}`, reason || money(request.amount), 'finance/expenses');
};

/* ----------------------------------------------------------------- payroll */

export const approvePay = (runId: ID, lineIds: ID[]): Change => (data, context) => {
  const run = data.payrollRuns.find((r) => r.id === runId);
  if (!run) return data;
  if (!context.can('payroll.approve')) throw new ActionError('Your role cannot approve pay.');
  if (run.status === 'draft') throw new ActionError('This run has not been submitted yet.');
  if (run.preparedBy === context.me.id) throw new ActionError('You prepared this run, so someone else has to approve it.');
  const allowed = run.lines.filter((line) => lineIds.includes(line.id) && line.memberId !== context.me.id && !line.approvedBy);
  if (allowed.length === 0) throw new ActionError('You cannot approve your own pay.');
  const lines = run.lines.map((line) => (allowed.includes(line) ? { ...line, approvedBy: context.me.id } : line));
  const done = lines.every((line) => line.approvedBy);
  return {
    ...data,
    payrollRuns: patch(data.payrollRuns, runId, { lines, status: done ? 'approved' : run.status, history: [...run.history, entry(context, `Approved pay for ${allowed.length} ${allowed.length === 1 ? 'person' : 'people'}`)] }),
  };
};

export const recordPay = (runId: ID, lineId: ID, payment: Omit<PayrollPayment, 'id' | 'recordedBy'>): Change => (data, context) => {
  const run = data.payrollRuns.find((r) => r.id === runId);
  const line = run?.lines.find((l) => l.id === lineId);
  if (!run || !line) return data;
  if (!context.can('payroll.record')) throw new ActionError('Your role cannot record payroll payments.');
  if (!line.approvedBy) throw new ActionError('This pay has not been approved yet.');
  if (line.approvedBy === context.me.id) throw new ActionError('You approved this pay, so someone else has to record the payment.');
  if (payment.amount <= 0) throw new ActionError('Enter an amount above zero.');
  if (payment.amount > payDue(line)) throw new ActionError(`Only ${money(payDue(line))} is still owed.`);
  if (localDate(payment.paidAt) > today()) throw new ActionError('Record a payment after it has been made, not before.');
  const reference = payment.reference.trim().toUpperCase();
  if (reference && data.payrollRuns.some((r) => r.lines.some((l) => l.payments.some((p) => !p.reversed && p.reference.toUpperCase() === reference)))) {
    throw new ActionError(`${payment.reference} is already recorded against another payment.`);
  }
  return {
    ...data,
    payrollRuns: patch(data.payrollRuns, runId, {
      lines: patch(run.lines, lineId, { payments: [...line.payments, { ...payment, id: uid('pp'), recordedBy: context.me.id }] }),
      history: [...run.history, entry(context, `Recorded a payment to ${nameOf(data, line.memberId)}`)],
    }),
  };
};

/* --------------------------------------------------------- shared messages */

export const decideShare = (messageId: ID, accept: boolean): Change => (data, context) => {
  const message = data.messages.find((m) => m.id === messageId);
  if (!message) return data;
  const room = data.conversations.find((c) => c.id === message.conversationId);
  const team = data.teams.find((t) => t.id === room?.teamId);
  if (team && team.leadId !== context.me.id && context.me.accessRole !== 'owner') throw new ActionError(`Only ${nameOf(data, team.leadId)} can accept messages into ${team.name}.`);
  return {
    ...data,
    messages: accept ? patch(data.messages, messageId, { pendingApproval: false }) : data.messages.filter((m) => m.id !== messageId),
  };
};

/** Sends a frozen copy to a person or a team. The original room stays closed. */
export const shareTo = (target: { teamId?: ID; memberId?: ID }, note: string, snapshot?: Omit<ForwardedSnapshot, 'sharedBy' | 'note'>, fromRoom?: ID): Change => (data, context) => {
  const { me } = context;
  if (data.conversations.find((c) => c.id === fromRoom)?.protected) {
    throw new ActionError('Messages in this room cannot be shared, because it holds pay or finance details.');
  }
  if (!note.trim() && !snapshot) throw new ActionError('Write something to send.');
  let next = data;
  let room = target.teamId
    ? data.conversations.find((c) => c.teamId === target.teamId)
    : data.conversations.find((c) => c.kind === 'dm' && c.memberIds.length === 2 && c.memberIds.includes(me.id) && c.memberIds.includes(target.memberId ?? ''));
  const team = data.teams.find((t) => t.id === target.teamId);
  const outside = Boolean(team && !team.memberIds.includes(me.id));
  if (team && outside && team.incomingShares === 'blocked') throw new ActionError(`${team.name} does not accept messages from outside the team.`);
  if (!room) {
    room = team ? { id: uid('c'), kind: 'team', name: team.name, teamId: team.id, memberIds: [] } : { id: uid('d'), kind: 'dm', name: '', memberIds: [me.id, target.memberId ?? ''] };
    next = { ...next, conversations: [...next.conversations, room] };
  }
  const held = Boolean(outside && team?.incomingShares === 'approval');
  const message: Message = {
    id: uid('m'), conversationId: room.id, authorId: me.id, at: context.now, body: snapshot ? '' : note.trim(), attachments: [], reactions: {}, pendingApproval: held || undefined,
    forwarded: snapshot ? { ...snapshot, sharedBy: me.id, note: note.trim() } : undefined,
  };
  next = { ...next, messages: [...next.messages, message] };
  return notify(next, context, team ? team.leadId : target.memberId, held ? `${me.name} wants to share messages` : `${me.name} shared something`, note.trim() || 'Open to read', `messages/${room.id}?m=${message.id}`);
};

/* --------------------------------------------------- everything to approve */

export interface Approval {
  id: string;
  kind: 'Payment' | 'Expense' | 'Payroll' | 'Task review' | 'Shared messages';
  title: string;
  detail: string;
  amount?: number;
  link: string;
  approve: Change;
  /** Missing when it cannot be sent back from here. */
  reject?: (reason: string) => Change;
}

/** What is waiting for this person, already filtered by the rules above. */
export const approvalsFor = (view: TenantData, context: Omit<ActionContext, 'now'>): Approval[] => {
  const { me, can } = context;
  const list: Approval[] = [];
  const name = (id: ID) => nameOf(view, id);
  if (can('finance.approve')) {
    view.transactions.filter((tx) => tx.status === 'submitted' && tx.createdBy !== me.id).forEach((tx) =>
      list.push({ id: tx.id, kind: 'Payment', title: `${tx.counterparty}, ${tx.memo}`, detail: `${tx.ref}, recorded by ${name(tx.createdBy)}`, amount: baseAmount(tx), link: `finance/transactions?open=${tx.id}`, approve: approveTx(tx.id), reject: (reason) => rejectTx(tx.id, reason) })
    );
  }
  if (can('budget.manage') || can('finance.approve')) {
    view.expenseRequests.filter((r) => r.status === 'requested' && r.requestedBy !== me.id).forEach((r) =>
      list.push({ id: r.id, kind: 'Expense', title: r.title, detail: `${name(r.requestedBy)}: ${r.reason}`, amount: r.amount, link: 'finance/expenses', approve: decideExpense(r.id, true), reject: (reason) => decideExpense(r.id, false, reason) })
    );
  }
  if (can('payroll.approve')) {
    view.payrollRuns.filter((run) => run.status === 'submitted' && run.preparedBy !== me.id).forEach((run) => {
      const waiting = run.lines.filter((line) => !line.approvedBy && line.memberId !== me.id);
      if (waiting.length === 0) return;
      list.push({ id: run.id, kind: 'Payroll', title: `Pay for ${waiting.length} people, ${run.period}`, detail: `Prepared by ${name(run.preparedBy)}`, amount: waiting.reduce((sum, line) => sum + payDue(line), 0), link: 'finance/payroll', approve: approvePay(run.id, waiting.map((line) => line.id)) });
    });
  }
  view.tasks.filter((t) => t.status === 'Review' && t.reviewerId === me.id).forEach((t) =>
    list.push({ id: t.id, kind: 'Task review', title: t.title, detail: `${name(t.assigneeId)} says it is ready`, link: `work/tasks?open=${t.id}`, approve: moveTask(t.id, 'Done'), reject: () => moveTask(t.id, 'Doing') })
  );
  view.messages.filter((m) => m.pendingApproval).forEach((m) => {
    const room = view.conversations.find((c) => c.id === m.conversationId);
    const team = view.teams.find((t) => t.id === room?.teamId);
    if (!team || team.leadId !== me.id) return;
    list.push({ id: m.id, kind: 'Shared messages', title: `Messages from ${m.forwarded?.from ?? 'another room'}`, detail: `${name(m.authorId)} wants to share them with ${team.name}`, link: `messages/${m.conversationId}?m=${m.id}`, approve: decideShare(m.id, true), reject: () => decideShare(m.id, false) });
  });
  return list;
};
