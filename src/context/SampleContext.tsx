import React, { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import type { ID, Member, QuarterId, TenantData, Unit } from '../types/workspace';
import { DEFAULT_ORG, sampleSession, store } from '../demo/store';
import { ActionError, SAMPLE } from '../lib/api/client';
import { refresh } from '../lib/api/query';
import { canFor, scopeData, type Can } from '../lib/access';
import { buildCashLines, buildLedger, paidByInvoice, type LedgerLine } from '../lib/finance';
import { quarterOf, uid } from '../lib/format';
import { ExampleContext, NamesContext, type Names } from './NamesContext';
import { useToast } from './ToastContext';
import { useWorkspace } from './WorkspaceContext';

/**
 * Sample data for the screens whose part of the backend is not built yet:
 * support, chat, documents, contracts, tables, payroll, activity profit, rules
 * and search. They read `view` and write through `act`, in this browser only.
 */

export { ActionError };

export interface ActionContext {
  me: Member;
  now: string;
  can: Can;
}

type Change = (data: TenantData, context: ActionContext) => TenantData;

interface SampleValue {
  org: string;
  me: Member;
  can: Can;
  view: TenantData;
  ledger: LedgerLine[];
  cashLedger: LedgerLine[];
  paid: Map<ID, number>;
  filters: { unitId: 'all' | ID; quarter: QuarterId };
  act: (label: string, object: string, change: Change, done?: string) => boolean;
  person: (id?: ID) => Member | undefined;
  personName: (id?: ID) => string;
  unit: (id?: ID) => Unit | undefined;
  inUnit: (id?: ID) => boolean;
  inQuarter: (iso: string) => boolean;
}

const SampleContext = createContext<SampleValue | undefined>(undefined);

export const SampleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const toast = useToast();
  const live = useWorkspace();
  const tenants = useSyncExternalStore(store.subscribe, store.all);
  const org = SAMPLE && tenants[live.org] ? live.org : DEFAULT_ORG;
  const data = tenants[org];

  // On a real company, borrow a sample person with the same role, under your name.
  const me = useMemo<Member>(() => {
    const active = data.members.filter((m) => m.status === 'active');
    if (SAMPLE) return active.find((m) => m.id === sampleSession.get().memberId) ?? active[0];
    const twin = active.find((m) => m.accessRole === live.me.accessRole) ?? active[0];
    return { ...twin, name: live.me.name };
  }, [data.members, live.me]);

  const can = useMemo(() => canFor(me), [me]);
  const view = useMemo(() => scopeData(data, me), [data, me]);
  const ledger = useMemo(() => {
    if (!can('finance.overview')) return [];
    const lines = buildLedger(data);
    return me.unitIds === 'all' ? lines : lines.filter((line) => me.unitIds.includes(line.unitId));
  }, [data, me, can]);
  const cashLedger = useMemo(() => (can('reports.finance') ? buildCashLines(data) : []), [data, can]);
  const paid = useMemo(() => {
    const visible = new Set(view.invoices.map((i) => i.id));
    return new Map(Array.from(paidByInvoice(data.transactions)).filter(([id]) => visible.has(id)));
  }, [data.transactions, view.invoices]);

  const act = useCallback<SampleValue['act']>(
    (label, object, change, done) => {
      const now = new Date().toISOString();
      try {
        const next = change(store.get(org) ?? data, { me, now, can });
        store.set(org, { ...next, audit: [{ id: uid('au'), at: now, by: me.id, action: label, object }, ...next.audit] });
        if (SAMPLE) void refresh();
        if (done) toast(done);
        return true;
      } catch (error) {
        if (!(error instanceof ActionError)) throw error;
        toast(error.message, 'problem');
        return false;
      }
    },
    [org, data, me, can, toast]
  );

  const { unitId, quarter } = live.filters;
  const value = useMemo<SampleValue>(() => {
    const known = data.units.some((u) => u.id === unitId) ? unitId : 'all';
    const person = (id?: ID) => (id === me.id ? me : data.members.find((m) => m.id === id));
    return {
      org, me, can, view, ledger, cashLedger, paid, act, person,
      filters: { unitId: known, quarter },
      personName: (id) => person(id)?.name ?? 'Someone',
      unit: (id) => data.units.find((u) => u.id === id),
      inUnit: (id) => known === 'all' || id === known,
      inQuarter: (iso) => quarterOf(iso) === quarter,
    };
  }, [org, data, me, can, view, ledger, cashLedger, paid, act, unitId, quarter]);

  const names = useMemo<Names>(
    () => ({ personName: (id) => value.personName(id ?? undefined), photoOf: () => null, unitTag: (id) => value.unit(id ?? undefined) }),
    [value]
  );

  return (
    <NamesContext.Provider value={names}>
      <SampleContext.Provider value={value}>
        {!SAMPLE && (
          <p className="ob-sample-strip" role="note">
            Example data. This screen is not connected to your company yet, and what you change here stays in this browser.
          </p>
        )}
        <ExampleContext.Provider value={!SAMPLE}>{children}</ExampleContext.Provider>
      </SampleContext.Provider>
    </NamesContext.Provider>
  );
};

export const useSample = (): SampleValue => {
  const value = useContext(SampleContext);
  if (!value) throw new Error('useSample must be used inside SampleProvider');
  return value;
};
