import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Budget, Currency, ID, Member, QuarterId, TenantData, Unit } from '../types/workspace';
import { createSeed } from '../data/seed';
import { canFor, scopeData, type Can } from '../lib/access';
import { bankBalance, budgetProgress, buildCashLines, buildLedger, paidByInvoice, quartersIn, type LedgerLine } from '../lib/finance';
import { quarterOf, today, uid } from '../lib/format';
import { useToast } from './ToastContext';

/**
 * One store for the whole workspace. There is no server yet, so it keeps the
 * sample companies in the browser's local storage. Screens read `view`, which
 * is already cut down to what this person may see, and write through `act`.
 */

const DATA_KEY = 'onboad.workspace.v2';
const PREFS_KEY = 'onboad.prefs.v1';

export const DEFAULT_ORG = 'mecurixtech';
const DEFAULT_MEMBER = 'u6';

/** Thrown inside an action to refuse it and tell the person why. */
export class ActionError extends Error {}

export interface ActionContext {
  me: Member;
  now: string;
  can: Can;
}

type Change = (data: TenantData, context: ActionContext) => TenantData;

export interface Filters {
  unitId: 'all' | ID;
  quarter: QuarterId;
  currency: 'all' | Currency;
}

interface Prefs {
  memberId: ID;
  collapsed: boolean;
  openGroup: string;
  filters: Record<string, Partial<Filters>>;
  lastPath: string;
}

interface WorkspaceValue {
  org: string;
  companies: Array<{ id: string; name: string }>;
  me: Member;
  can: Can;
  /** Scoped data: safe to render. */
  view: TenantData;
  /** Every ledger line this person may see, filtered to their units. */
  ledger: LedgerLine[];
  /** The same lines dated by when money moved. */
  cashLedger: LedgerLine[];
  /** Totals worked out from the full books, for people whose own view leaves out
      the pay records or transactions behind them. */
  bankOf: (accountId: ID, asOf?: string) => number;
  budgetOf: (budget: Budget) => ReturnType<typeof budgetProgress>;
  paid: Map<ID, number>;
  filters: Filters;
  setFilters: (change: Partial<Filters>) => void;
  quarters: QuarterId[];
  /** Runs a change. Returns false (and shows why) if it was refused. */
  act: (label: string, object: string, change: Change, done?: string) => boolean;
  switchMember: (id: ID) => void;
  prefs: Prefs;
  setPrefs: (change: Partial<Prefs>) => void;
  resetDemo: () => void;
  person: (id?: ID) => Member | undefined;
  personName: (id?: ID) => string;
  unit: (id?: ID) => Unit | undefined;
  inUnit: (id?: ID) => boolean;
  inQuarter: (iso: string) => boolean;
}

const WorkspaceContext = createContext<WorkspaceValue | undefined>(undefined);

const read = <T,>(key: string): T | null => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or switched off. The session still works.
  }
};

const EMPTY_PREFS: Prefs = { memberId: DEFAULT_MEMBER, collapsed: false, openGroup: '', filters: {}, lastPath: '' };

export const lastSafePath = (): string => read<Prefs>(PREFS_KEY)?.lastPath || `/o/${DEFAULT_ORG}/home`;

/** Latest quarter with posted money in it, so the first view is never empty. */
const startQuarter = (data: TenantData): QuarterId => {
  const dates = data.transactions.map((tx) => tx.postingDate).sort();
  return dates.length ? quarterOf(dates[dates.length - 1]) : quarterOf(today());
};

export const WorkspaceProvider: React.FC<{ org: string; children: React.ReactNode }> = ({ org, children }) => {
  const toast = useToast();
  const [tenants, setTenants] = useState<Record<string, TenantData>>(() => read<Record<string, TenantData>>(DATA_KEY) ?? createSeed());
  const [prefs, setPrefsState] = useState<Prefs>(() => ({ ...EMPTY_PREFS, ...read<Prefs>(PREFS_KEY) }));
  const latest = useRef(tenants);
  latest.current = tenants;

  useEffect(() => {
    const timer = window.setTimeout(() => write(DATA_KEY, tenants), 250);
    return () => window.clearTimeout(timer);
  }, [tenants]);
  useEffect(() => write(PREFS_KEY, prefs), [prefs]);

  const setPrefs = useCallback((change: Partial<Prefs>) => setPrefsState((prev) => ({ ...prev, ...change })), []);

  const data = tenants[org];
  const me = useMemo(
    () => data.members.find((m) => m.id === prefs.memberId && m.status === 'active') ?? data.members.filter((m) => m.status === 'active')[0],
    [data.members, prefs.memberId]
  );
  const can = useMemo(() => canFor(me), [me]);
  const view = useMemo(() => scopeData(data, me), [data, me]);

  const ledger = useMemo(() => {
    if (!can('finance.overview')) return [];
    const lines = buildLedger(data);
    return me.unitIds === 'all' ? lines : lines.filter((line) => me.unitIds.includes(line.unitId));
  }, [data, me, can]);
  const cashLedger = useMemo(() => (can('reports.finance') ? buildCashLines(data) : []), [data, can]);

  const paid = useMemo(() => {
    const all = paidByInvoice(data.transactions);
    const visible = new Set(view.invoices.map((i) => i.id));
    return new Map(Array.from(all).filter(([id]) => visible.has(id)));
  }, [data.transactions, view.invoices]);

  const quarters = useMemo(() => quartersIn(data), [data]);
  const filters = useMemo<Filters>(() => {
    const saved = prefs.filters[org] ?? {};
    return {
      unitId: saved.unitId && view.units.some((u) => u.id === saved.unitId) ? saved.unitId : 'all',
      quarter: saved.quarter && quarters.includes(saved.quarter) ? saved.quarter : startQuarter(data),
      currency: saved.currency ?? 'all',
    };
  }, [prefs.filters, org, view.units, quarters, data]);

  const setFilters = useCallback(
    (change: Partial<Filters>) =>
      setPrefsState((prev) => ({ ...prev, filters: { ...prev.filters, [org]: { ...prev.filters[org], ...change } } })),
    [org]
  );

  const act = useCallback<WorkspaceValue['act']>(
    (label, object, change, done) => {
      const now = new Date().toISOString();
      try {
        const next = change(latest.current[org], { me, now, can });
        const audited = { ...next, audit: [{ id: uid('au'), at: now, by: me.id, action: label, object }, ...next.audit] };
        latest.current = { ...latest.current, [org]: audited };
        setTenants(latest.current);
        if (done) toast(done);
        return true;
      } catch (error) {
        if (!(error instanceof ActionError)) throw error;
        toast(error.message, 'problem');
        return false;
      }
    },
    [org, me, can, toast]
  );

  const value = useMemo<WorkspaceValue>(() => {
    const person = (id?: ID) => data.members.find((m) => m.id === id);
    return {
      org,
      companies: Object.values(tenants)
        .filter((t) => t.members.some((m) => m.id === me.id && m.status === 'active'))
        .map((t) => ({ id: t.org.id, name: t.org.name })),
      me,
      can,
      view,
      ledger,
      cashLedger,
      bankOf: (accountId, asOf) => (can('ledger.view') ? bankBalance(data, accountId, asOf) : 0),
      budgetOf: (budget) => budgetProgress(budget, data, ledger),
      paid,
      filters,
      setFilters,
      quarters,
      act,
      switchMember: (id) => setPrefs({ memberId: id }),
      prefs,
      setPrefs,
      resetDemo: () => {
        setTenants(createSeed());
        setPrefsState((prev) => ({ ...EMPTY_PREFS, memberId: prev.memberId }));
        toast('Sample data restored');
      },
      person,
      personName: (id) => person(id)?.name ?? 'Someone',
      unit: (id) => data.units.find((u) => u.id === id),
      inUnit: (id) => filters.unitId === 'all' || id === filters.unitId,
      inQuarter: (iso) => quarterOf(iso) === filters.quarter,
    };
  }, [org, tenants, data, me, can, view, ledger, cashLedger, paid, filters, setFilters, quarters, act, prefs, setPrefs, toast]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export const useWorkspace = (): WorkspaceValue => {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return value;
};

export const companyExists = (org: string): boolean => org in (read<Record<string, TenantData>>(DATA_KEY) ?? createSeed());
