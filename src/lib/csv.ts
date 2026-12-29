import { parseMoney } from './format';

/** RFC 4180 style parser: quoted fields, escaped quotes, CRLF. */
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  row.push(cell.trim());
  if (row.some((value) => value !== '')) rows.push(row);
  return rows;
};

/** Text starting with = + - @ runs as a formula in Excel, so it is defused. */
const safeCell = (value: string | number): string => {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t]/.test(text) && !/^-?[\d.,]+$/.test(text)) {
    text = `'${text}`;
  }
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (rows: Array<Array<string | number>>): string =>
  rows.map((row) => row.map(safeCell).join(',')).join('\r\n');

/** Accepts 2026-12-05, 05/12/2026 and 5-Dec-2026. Day first, as banks here do. */
export const parseDate = (text: string): string | null => {
  const value = text.trim();
  let y = 0;
  let m = 0;
  let d = 0;
  let match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else {
    match = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/.exec(value);
    if (match) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
    else {
      match = /^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-](\d{4})/.exec(value);
      if (!match) return null;
      const months = 'janfebmaraprmayjunjulaugsepoctnovdec';
      const at = months.indexOf(match[2].toLowerCase());
      if (at < 0 || at % 3 !== 0) return null;
      [d, m, y] = [Number(match[1]), at / 3 + 1, Number(match[3])];
    }
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
};

export type ImportField = 'date' | 'narration' | 'debit' | 'credit' | 'amount' | 'reference';

export const IMPORT_FIELDS: Array<{ id: ImportField; label: string; hints: string[] }> = [
  { id: 'date', label: 'Date', hints: ['date', 'posted', 'paid at'] },
  { id: 'narration', label: 'Narration', hints: ['narration', 'description', 'details', 'remarks', 'customer'] },
  { id: 'debit', label: 'Money out', hints: ['debit', 'withdrawal', 'money out'] },
  { id: 'credit', label: 'Money in', hints: ['credit', 'deposit', 'lodgement', 'money in'] },
  { id: 'amount', label: 'Signed amount', hints: ['amount', 'net'] },
  { id: 'reference', label: 'Reference', hints: ['reference', 'ref', 'transaction id'] },
];

export type Mapping = Partial<Record<ImportField, number>>;

export const guessMapping = (header: string[]): Mapping => {
  const mapping: Mapping = {};
  const taken = new Set<number>();
  for (const field of IMPORT_FIELDS) {
    const index = header.findIndex(
      (name, i) => !taken.has(i) && field.hints.some((hint) => name.toLowerCase().includes(hint))
    );
    if (index >= 0) {
      mapping[field.id] = index;
      taken.add(index);
    }
  }
  return mapping;
};

export interface ParsedRow {
  line: number;
  date: string;
  narration: string;
  amount: number;
  reference: string;
  fingerprint: string;
  error?: string;
  duplicate?: boolean;
}

/** Stable identity for a bank line, so importing a file twice adds nothing. */
export const fingerprint = (
  accountId: string,
  date: string,
  amount: number,
  reference: string,
  narration: string
): string =>
  [accountId, date, amount, reference.trim().toUpperCase() || narration.trim().toUpperCase()].join('|');

export const readRows = (
  rows: string[][],
  mapping: Mapping,
  accountId: string,
  known: Set<string>
): ParsedRow[] => {
  // Two equal charges on one day are both real, so the second one gets its own
  // identity. Importing the same file again still finds both.
  const times = new Map<string, number>();
  const at = (row: string[], field: ImportField) => {
    const index = mapping[field];
    return index === undefined ? '' : (row[index] ?? '');
  };

  return rows.map((row, i) => {
    const date = parseDate(at(row, 'date'));
    const narration = at(row, 'narration');
    const reference = at(row, 'reference');
    const problems: string[] = [];
    if (!date) problems.push('Date not recognised');

    let amount: number | null = null;
    const rawOut = at(row, 'debit');
    const rawIn = at(row, 'credit');
    if (rawOut || rawIn) {
      const out = rawOut ? parseMoney(rawOut) : 0;
      const into = rawIn ? parseMoney(rawIn) : 0;
      if (out === null || into === null) problems.push('Amount is not a number');
      else amount = into - Math.abs(out);
    } else if (at(row, 'amount')) {
      amount = parseMoney(at(row, 'amount'));
      if (amount === null) problems.push('Amount is not a number');
    }
    if (amount === null && problems.length === 0) problems.push('No amount');
    if (amount === 0) problems.push('Amount is zero');

    const same = fingerprint(accountId, date ?? '', amount ?? 0, reference, narration);
    const nth = (times.get(same) ?? 0) + 1;
    if (problems.length === 0) times.set(same, nth);
    const key = nth === 1 ? same : `${same}|${nth}`;
    const duplicate = problems.length === 0 && known.has(key);

    return {
      line: i + 2,
      date: date ?? at(row, 'date'),
      narration,
      amount: amount ?? 0,
      reference,
      fingerprint: key,
      error: problems.join('. ') || undefined,
      duplicate,
    };
  });
};
