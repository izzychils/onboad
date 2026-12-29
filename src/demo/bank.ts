import type * as Api from '../types/api';
import type { BankRow, TenantData } from '../types/workspace';
import { excludeRow, linkRow, unlinkRow } from '../lib/actions';
import { IMPORT_FIELDS, guessMapping, parseCsv, readRows, type Mapping } from '../lib/csv';
import { bankBalance, matchable, signedAmount, suggestMatches } from '../lib/finance';
import { localDate, monthName, uid } from '../lib/format';
import { found, holds, isLive, no, ok, page, type OrgCall, type Route } from './kernel';
import { versionOf } from './store';

/* Bank statements: read a file, then explain every line of it. */

interface Upload {
  id: string;
  org: string;
  accountId: string;
  fileName: string;
  grid: string[][];
  mapping: Mapping;
  createdBy: string;
  createdAt: string;
}

/** Files that were read and not confirmed yet. They go when the page is closed. */
const uploads = new Map<string, Upload>();

const see = (c: OrgCall, may: 'ledger.view' | 'finance.import' | 'finance.record') => {
  c.need(may, may === 'finance.record' ? 'Your role cannot match bank lines.' : 'Your role cannot see bank lines.');
  c.everyUnit('A bank account belongs to the whole company, so you need to see every unit.');
};
const bank = (data: TenantData, id: string) => {
  const account = data.accounts.find((a) => a.id === id && a.isBank);
  if (!account) throw no(422, 'invalid', 'Choose an account from the list.', 'accountId');
  return account;
};

const names = (u: Upload): Api.BankImport['mapping'] => Object.fromEntries(IMPORT_FIELDS.flatMap((f) => { const at = u.mapping[f.id]; return at === undefined ? [] : [[f.id, u.grid[0][at]]]; }));
const linesOf = (data: TenantData, u: Upload) => readRows(u.grid.slice(1), u.mapping, u.accountId, new Set(data.bankRows.filter((r) => r.accountId === u.accountId).map((r) => r.fingerprint)));
const needsColumns = ({ mapping: m }: Upload) => m.date === undefined || (m.amount === undefined && (m.debit === undefined || m.credit === undefined));

const uploadOut = (u: Upload): Api.BankImport => ({ id: u.id, accountId: u.accountId, fileName: u.fileName, status: 'read', mapping: names(u), saved: 0, repeated: 0, rejected: 0, createdBy: u.createdBy, createdAt: u.createdAt, version: 1 });
const preview = (c: OrgCall, u: Upload): Api.ImportPreview => {
  const wait = needsColumns(u);
  const lines = wait ? [] : linesOf(c.data, u);
  const ready = lines.filter((l) => !l.error && !l.duplicate);
  return {
    ...uploadOut(u), columns: u.grid[0], needsColumns: wait, counts: { ready: ready.length, repeated: lines.filter((l) => l.duplicate).length, rejected: lines.filter((l) => l.error).length }, total: ready.reduce((n, l) => n + l.amount, 0),
    rows: lines.map((l) => ({ line: l.line, date: l.error?.includes('Date') ? null : l.date, narration: l.narration, amount: l.error?.includes('mount') ? null : l.amount, reference: l.reference, state: l.error ? 'rejected' : l.duplicate ? 'repeated' : 'ready', problem: l.error ?? '', raw: l.error ? u.grid[l.line - 1] : null })),
  };
};
const upload = (c: OrgCall) => {
  if (c.data.bankImports.some((i) => i.id === c.params.id)) throw no(409, 'wrong_status', 'These lines are already imported.');
  return found([uploads.get(c.params.id)].find((u) => u?.org === c.org), 'import');
};

const rowOut = (c: OrgCall, r: BankRow): Api.BankRow => ({
  id: r.id, accountId: r.accountId, date: r.date, narration: r.narration, amount: r.amount, reference: r.reference, status: r.status, reason: r.reason ?? '', version: versionOf(r),
  matches: r.payrollRunId
    ? [{ transactionId: '', ref: 'Payroll', counterparty: `Staff pay for ${monthName(r.payrollRunId.replace('pr-', ''))}`, amount: r.amount }]
    : r.txIds.flatMap((id) => { const t = c.data.transactions.find((x) => x.id === id); return t ? [{ transactionId: t.id, ref: t.ref, counterparty: t.counterparty, amount: signedAmount(t, r.accountId) }] : []; }),
});
const row = (c: OrgCall) => found(c.data.bankRows.find((r) => r.id === c.params.id), 'bank line');

const lastStatement = (data: TenantData, accountId: string) => data.bankImports.filter((i) => i.accountId === accountId).sort((a, b) => b.importedAt.localeCompare(a.importedAt))[0];

export const bankRoutes: Array<Route<OrgCall>> = [
  ['POST', '/bank/imports', async (c) => {
    see(c, 'finance.import');
    const form = c.body instanceof FormData ? c.body : new FormData();
    const file = form.get('file');
    const accountId = String(form.get('accountId') ?? '');
    bank(c.data, accountId);
    if (!(file instanceof File) || !/\.csv$/i.test(file.name)) throw no(415, 'wrong_type', 'This is not a CSV file. In Excel, choose Save as, then CSV.', 'file');
    if (file.size > 10 * 1024 * 1024) throw no(413, 'too_large', 'Keep the file under 10 MB. Split it by month.', 'file');
    const grid = parseCsv(await file.text());
    if (grid.length < 2) throw no(415, 'wrong_type', 'That file has no lines under its first row.', 'file');
    const made: Upload = { id: uid('imp'), org: c.org, accountId, fileName: file.name, grid, mapping: guessMapping(grid[0]), createdBy: c.me.id, createdAt: c.now };
    uploads.set(made.id, made);
    return ok(preview(c, made), 'Check the lines before you import them.');
  }],
  ['GET', '/bank/imports', (c) => {
    see(c, 'ledger.view');
    const saved = c.data.bankImports.map((i): Api.BankImport => ({ id: i.id, accountId: i.accountId, fileName: i.fileName, status: 'saved', mapping: {}, saved: i.added, repeated: i.duplicates, rejected: i.rejected, createdBy: i.by, createdAt: i.importedAt, version: versionOf(i) }));
    return ok([...Array.from(uploads.values()).filter((u) => u.org === c.org).map(uploadOut), ...saved].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100), 'Imports');
  }],
  ['GET', '/bank/imports/:id', (c) => {
    see(c, 'finance.import');
    return ok(preview(c, upload(c)), 'Import');
  }],
  ['PUT', '/bank/imports/:id/mapping', (c) => {
    see(c, 'finance.import');
    const u = upload(c);
    const { mapping } = c.fresh<{ mapping: Api.BankImport['mapping'] }>({});
    const next: Mapping = {};
    for (const field of IMPORT_FIELDS) {
      const name = mapping[field.id];
      if (!name) continue;
      const at = u.grid[0].indexOf(name);
      if (at < 0) throw no(422, 'invalid', 'Choose columns from the file.', 'mapping');
      if (Object.values(next).includes(at)) throw no(422, 'invalid', 'Use each column once.', 'mapping');
      next[field.id] = at;
    }
    const changed = { ...u, mapping: next };
    if (needsColumns(changed)) throw no(422, 'invalid', 'Choose the amount column, or money out and money in.', 'mapping');
    uploads.set(u.id, changed);
    return ok(preview(c, changed), 'Read again with the new columns.');
  }],
  ['POST', '/bank/imports/:id/confirm', (c) => {
    see(c, 'finance.import');
    const u = upload(c);
    const { leaveOut = [], openingBalance, closingBalance } = c.fresh<{ leaveOut?: number[]; openingBalance?: number; closingBalance?: number }>({});
    if (needsColumns(u)) throw no(422, 'invalid', 'Tell us which column is which first.', 'mapping');
    const lines = linesOf(c.data, u);
    const good = lines.filter((l) => !l.error && !l.duplicate && !leaveOut.includes(l.line));
    const net = good.reduce((n, l) => n + l.amount, 0);
    if (openingBalance !== undefined && closingBalance !== undefined && openingBalance + net !== closingBalance) {
      throw no(409, 'does_not_add_up', 'The lines do not add up to the closing balance. Check the columns and the rejected lines.', 'closingBalance', { difference: closingBalance - openingBalance - net });
    }
    const opening = openingBalance ?? (closingBalance === undefined ? lastStatement(c.data, u.accountId)?.closingBalance ?? bankBalance(c.data, u.accountId) : closingBalance - net);
    const record = {
      id: u.id, fileName: u.fileName, accountId: u.accountId, source: u.accountId === 'a-1020' ? ('Paystack export' as const) : ('Bank CSV' as const), importedAt: c.now, by: c.me.id, openingBalance: opening, closingBalance: opening + net,
      added: good.length, duplicates: lines.filter((l) => l.duplicate).length, rejected: lines.filter((l) => l.error).length,
    };
    c.save('Imported a bank statement', `${u.fileName}, ${good.length} lines`, (data) => ({
      ...data,
      bankImports: [record, ...data.bankImports],
      bankRows: [...data.bankRows, ...good.map((l, i): BankRow => ({ id: `${u.id}-${i}`, importId: u.id, accountId: u.accountId, date: l.date, narration: l.narration, amount: l.amount, reference: l.reference, fingerprint: l.fingerprint, status: 'unmatched', txIds: [] }))],
    }));
    uploads.delete(u.id);
    return ok({ ...uploadOut(u), status: 'saved', saved: record.added, repeated: record.duplicates, rejected: record.rejected, version: 2 } satisfies Api.BankImport, `${good.length} new ${good.length === 1 ? 'line' : 'lines'} imported.`);
  }],

  ['GET', '/bank/rows', (c) => {
    see(c, 'ledger.view');
    const { q } = c;
    const rows = c.data.bankRows
      .filter((r) => (!q.get('account') || r.accountId === q.get('account')) && (!q.get('status') || r.status === q.get('status')) && holds(`${r.narration} ${r.reference}`, q.get('q')))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    const part = page(rows, q);
    return ok({ rows: part.rows.map((r) => rowOut(c, r)), next: part.next } satisfies Api.BankRowsPage, 'Bank lines');
  }],
  ['GET', '/bank/rows/:id/suggestions', (c) => {
    see(c, 'ledger.view');
    const line = row(c);
    if (line.status !== 'unmatched') return ok([], 'Likely payments');
    return ok(suggestMatches(line, matchable(c.data, line.accountId)).map((s): Api.Suggestion => ({ transactionId: s.tx.id, ref: s.tx.ref, counterparty: s.tx.counterparty, date: localDate(s.tx.occurredAt), amount: signedAmount(s.tx, line.accountId), points: s.score, confidence: s.confidence, reasons: s.reasons })), 'Likely payments');
  }],
  ['POST', '/bank/rows/:id/match', (c) => {
    see(c, 'finance.record');
    const line = row(c);
    const { transactionIds } = c.fresh<{ transactionIds: string[] }>(line);
    if (line.status !== 'unmatched') throw no(409, 'wrong_status', 'This line is already dealt with. Undo that first.');
    if (!transactionIds.length) throw no(422, 'invalid', 'Choose payments from the list.', 'transactionIds');
    const taken = new Set(c.data.bankRows.filter((r) => r.accountId === line.accountId).flatMap((r) => r.txIds));
    for (const id of transactionIds) {
      const tx = c.data.transactions.find((t) => t.id === id);
      if (!tx) throw no(422, 'invalid', 'Choose payments from the list.', 'transactionIds');
      if (tx.bankAccountId !== line.accountId && tx.toAccountId !== line.accountId) throw no(422, 'invalid', `${tx.ref} is not in this bank account.`, 'transactionIds');
      if (!isLive(tx) || tx.status === 'reversed') throw no(409, 'wrong_status', `${tx.ref} is not in the books, so it cannot be matched.`);
      if (taken.has(id)) throw no(409, 'already_matched', `${tx.ref} is already matched to another line.`);
    }
    c.save('Matched a bank line', line.narration, linkRow(line.id, transactionIds));
    return ok(rowOut(c, row(c)), 'Matched.');
  }],
  ['POST', '/bank/rows/:id/unmatch', (c) => {
    see(c, 'finance.record');
    const line = row(c);
    c.fresh(line);
    if (line.status === 'unmatched') throw no(409, 'wrong_status', 'This line is already waiting.');
    c.save('Undid a bank match', line.narration, unlinkRow(line.id));
    return ok(rowOut(c, row(c)), 'This line is waiting again.');
  }],
  ['POST', '/bank/rows/:id/exclude', (c) => {
    see(c, 'finance.record');
    const line = row(c);
    const { reason } = c.fresh<{ reason: string }>(line);
    if (line.status !== 'unmatched') throw no(409, 'wrong_status', 'This line is already dealt with. Undo that first.');
    c.save('Left out a bank line', `${line.narration}: ${reason}`, excludeRow(line.id, reason));
    return ok(rowOut(c, row(c)), 'Left out.');
  }],

  ['GET', '/bank/accounts/:id/summary', (c) => {
    see(c, 'ledger.view');
    const account = found(c.data.accounts.find((a) => a.id === c.params.id && a.isBank), 'account');
    const rows = c.data.bankRows.filter((r) => r.accountId === account.id);
    const count = (status: BankRow['status']) => rows.filter((r) => r.status === status).length;
    const books = bankBalance(c.data, account.id);
    const statement = lastStatement(c.data, account.id)?.closingBalance ?? 0;
    const done = count('matched') + count('excluded');
    return ok({
      accountId: account.id, currency: account.currency ?? 'NGN', statement, books, difference: statement - books, lines: rows.length, unmatched: count('unmatched'), matched: count('matched'), excluded: count('excluded'), doneShare: rows.length ? Math.round((done / rows.length) * 1000) / 10 : 0,
    } satisfies Api.BankSummary, account.name);
  }],
];
