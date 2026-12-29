import type { CurrencyCode as Currency, QuarterId } from '../types/api';

/* ------------------------------------------------------------------- money */

const SYMBOL: Record<Currency, string> = { NGN: '₦', USD: '$', EUR: '€', GBP: '£' };

/** Minor units to display text: 12345600 -> "₦123,456.00" (kobo only if any). */
export const money = (minor: number, currency: Currency = 'NGN'): string => {
  const abs = Math.abs(minor);
  const text = (abs / 100).toLocaleString('en-NG', {
    minimumFractionDigits: abs % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${minor < 0 ? '-' : ''}${SYMBOL[currency]}${text}`;
};

/** Compact money for tiles and chart axes: ₦1.24M. */
export const moneyShort = (minor: number, currency: Currency = 'NGN'): string => {
  const abs = Math.abs(minor) / 100;
  const sign = minor < 0 ? '-' : '';
  const s = SYMBOL[currency];
  const trim = (n: number) => String(Number(n.toFixed(abs >= 1e8 ? 0 : abs >= 1e7 ? 1 : 2)));
  if (abs >= 1e6) return `${sign}${s}${trim(abs / 1e6)}M`;
  if (abs >= 1e4) return `${sign}${s}${Math.round(abs / 1e3)}K`;
  return `${sign}${s}${Math.round(abs).toLocaleString('en-NG')}`;
};

/** Typed text to minor units without going through floating point. */
export const parseMoney = (text: string): number | null => {
  const clean = text.replace(/[₦$€£,\s]/g, '');
  const match = /^(-|\()?(\d+)(?:\.(\d{1,2}))?\)?$/.exec(clean);
  if (!match) return null;
  const minor = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0') || 0);
  return match[1] ? -minor : minor;
};

/** Minor units back to an editable string. */
export const moneyInput = (minor: number): string =>
  minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);

export const percent = (ratio: number | null, digits = 0): string =>
  ratio === null || !Number.isFinite(ratio) ? 'N/A' : `${(ratio * 100).toFixed(digits)}%`;

/* ------------------------------------------------------------------- dates */

let ZONE = 'Africa/Lagos';

/** Dates are shown on the company's clock, whatever this computer is set to. */
export const setZone = (zone: string): void => {
  try {
    new Date().toLocaleDateString('en-CA', { timeZone: zone });
    ZONE = zone;
  } catch {
    // A zone this browser does not know: keep the one we have.
  }
};

/** Hour of the day on the company's clock. */
export const hourNow = (): number => Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: ZONE }));

/** Today on the company's clock as YYYY-MM-DD. */
export const today = (): string => new Date().toLocaleDateString('en-CA', { timeZone: ZONE });

const asDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);

export const day = (iso?: string | null): string =>
  iso
    ? asDate(iso).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: ZONE,
      })
    : '-';

export const dayShort = (iso: string): string =>
  asDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: ZONE });

export const clock = (iso: string): string =>
  asDate(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: ZONE });

export const dateTime = (iso: string): string => `${day(iso)}, ${clock(iso)}`;

/** The company's calendar date of a UTC timestamp, so quarter edges land correctly. */
export const localDate = (iso: string): string =>
  iso.length === 10 ? iso : new Date(iso).toLocaleDateString('en-CA', { timeZone: ZONE });

export const daysBetween = (from: string, to: string): number =>
  Math.round((asDate(localDate(to)).getTime() - asDate(localDate(from)).getTime()) / 86400000);

export const addDays = (iso: string, count: number): string => {
  const d = asDate(localDate(iso));
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
};

export const relativeDay = (iso: string): string => {
  const gap = daysBetween(today(), iso);
  if (gap === 0) return 'Today';
  if (gap === 1) return 'Tomorrow';
  if (gap === -1) return 'Yesterday';
  if (gap < 0) return `${-gap} days ago`;
  if (gap < 8) return `In ${gap} days`;
  return dayShort(iso);
};

/** Counts in days however far off, for things that run out. */
export const daysAway = (iso: string): string => {
  const gap = daysBetween(today(), iso);
  if (gap === 0) return 'ends today';
  const days = `${Math.abs(gap).toLocaleString('en-NG')} ${Math.abs(gap) === 1 ? 'day' : 'days'}`;
  return gap > 0 ? `${days} left` : `${days} ago`;
};

export const monthName = (period: string): string =>
  asDate(`${period}-15`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

export const monthShort = (period: string): string =>
  asDate(`${period}-15`).toLocaleDateString('en-GB', { month: 'short' });

/* ---------------------------------------------------------------- quarters */

export const quarterOf = (iso: string): QuarterId => {
  const d = localDate(iso);
  return `${d.slice(0, 4)}-Q${Math.ceil(Number(d.slice(5, 7)) / 3)}`;
};

export const quarterLabel = (q: QuarterId): string => `${q.slice(5)} ${q.slice(0, 4)}`;

export const shiftQuarter = (q: QuarterId, by: number): QuarterId => {
  const index = Number(q.slice(0, 4)) * 4 + Number(q.slice(6)) - 1 + by;
  return `${Math.floor(index / 4)}-Q${(index % 4) + 1}`;
};

export const quarterMonths = (q: QuarterId): string[] => {
  const first = (Number(q.slice(6)) - 1) * 3 + 1;
  return [0, 1, 2].map((i) => `${q.slice(0, 4)}-${String(first + i).padStart(2, '0')}`);
};

export const monthEnd = (period: string): string =>
  new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0))
    .toISOString()
    .slice(0, 10);

export const quarterEnd = (q: QuarterId): string => monthEnd(quarterMonths(q)[2]);

/* -------------------------------------------------------------------- misc */

let counter = 0;
export const uid = (prefix: string): string => {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}`;
};

export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

export const fileSize = (bytes?: number): string => {
  if (!bytes) return '';
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

export const seconds = (total = 0): string =>
  `${Math.floor(total / 60)}:${String(Math.floor(total % 60)).padStart(2, '0')}`;

export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count.toLocaleString('en-NG')} ${count === 1 ? one : many}`;

export const patch = <T extends { id: string }>(list: T[], id: string, change: Partial<T>): T[] =>
  list.map((item) => (item.id === id ? { ...item, ...change } : item));

/** Hands the browser a text file to save. */
export const download = (name: string, content: string, type = 'text/csv'): void => {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};
