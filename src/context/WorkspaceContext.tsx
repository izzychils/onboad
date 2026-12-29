import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, RotateCw } from 'lucide-react';
import type { Permission } from '../lib/access';
import { useApi } from '../lib/api/query';
import { quarterOf, setZone, shiftQuarter, today } from '../lib/format';
import type { Announcement, Bootstrap, Company, CompanySettings, CurrencyCode, ID, Member, QuarterId, Unit } from '../types/api';
import { Button, Empty } from '../components/ui/kit';
import { NamesContext, type Names } from './NamesContext';
import { useSession } from './SessionContext';

/* The company that is open: who is asking, its units and its people. Every
   other answer only has ids, and the names for them are looked up here. */

const PREFS_KEY = 'onboad.prefs.v1';

export interface Filters {
  unitId: 'all' | ID;
  quarter: QuarterId;
  currency: 'all' | CurrencyCode;
}

/** How this browser likes its screens. Nothing here is company data. */
interface Prefs {
  collapsed: boolean;
  openGroup: string;
  filters: Record<string, Partial<Filters>>;
  lastPath: string;
}

export type Can = (permission: Permission) => boolean;

interface WorkspaceValue {
  /** The company's web name, as in the address. */
  org: string;
  companies: Company[];
  me: Member;
  can: Can;
  company: CompanySettings;
  units: Unit[];
  /** Everyone working here or invited. People who left are not in it. */
  members: Member[];
  announcements: Announcement[];
  /** An address inside this company: at('/tasks'). */
  at: (path: string) => string;
  filters: Filters;
  setFilters: (change: Partial<Filters>) => void;
  quarters: QuarterId[];
  /** Asks for the unit in the filters, or nothing for all of them. */
  unitFilter: ID | undefined;
  prefs: Prefs;
  setPrefs: (change: Partial<Prefs>) => void;
  person: (id?: ID | null) => Member | undefined;
  personName: (id?: ID | null) => string;
  unit: (id?: ID | null) => Unit | undefined;
}

const WorkspaceContext = createContext<WorkspaceValue | undefined>(undefined);

const EMPTY_PREFS: Prefs = { collapsed: false, openGroup: '', filters: {}, lastPath: '' };

const readPrefs = (): Prefs => {
  try {
    return { ...EMPTY_PREFS, ...(JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>) };
  } catch {
    return EMPTY_PREFS;
  }
};

export const lastPath = (): string => readPrefs().lastPath;

const Opening: React.FC = () => (
  <div className="ob-app">
    <div className="ob-body">
      <main className="ob-page" aria-busy="true" aria-label="Opening your company">
        <span className="ob-skeleton is-title" />
        <div className="ob-stats">{[0, 1, 2, 3].map((i) => <span key={i} className="ob-skeleton is-tile" />)}</div>
        <span className="ob-skeleton is-panel" />
      </main>
    </div>
  </div>
);

export const WorkspaceProvider: React.FC<{ org: string; children: React.ReactNode }> = ({ org, children }) => {
  const { me: account } = useSession();
  const navigate = useNavigate();
  const boot = useApi<Bootstrap>(`/orgs/${org}/bootstrap`);
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Storage can be full or switched off. The session still works.
    }
  }, [prefs]);

  const setPrefs = useCallback((change: Partial<Prefs>) => setPrefsState((prev) => ({ ...prev, ...change })), []);
  const setFilters = useCallback(
    (change: Partial<Filters>) => setPrefsState((prev) => ({ ...prev, filters: { ...prev.filters, [org]: { ...prev.filters[org], ...change } } })),
    [org]
  );

  const data = boot.data;
  // Dates and "today" follow the company's clock, not this computer's.
  if (data) setZone(data.company.timezone);

  const value = useMemo<WorkspaceValue | null>(() => {
    const me = data?.members.find((m) => m.id === data.me.memberId);
    if (!data || !me) return null;
    const person = (id?: ID | null) => data.members.find((m) => m.id === id);
    const unit = (id?: ID | null) => data.units.find((u) => u.id === id);
    const now = quarterOf(today());
    // From the first day of the books, or two years back when that is not shown.
    const first = data.company.openingDate ? quarterOf(data.company.openingDate) : shiftQuarter(now, -7);
    const quarters: QuarterId[] = [];
    for (let q = first; q <= shiftQuarter(now, 2) && quarters.length < 60; q = shiftQuarter(q, 1)) quarters.push(q);
    if (!quarters.includes(now)) quarters.push(now);
    const saved = prefs.filters[org] ?? {};
    const filters: Filters = {
      unitId: saved.unitId && unit(saved.unitId) ? saved.unitId : 'all',
      quarter: saved.quarter && quarters.includes(saved.quarter) ? saved.quarter : now,
      currency: saved.currency ?? 'all',
    };
    const allowed = new Set(data.me.permissions);
    return {
      org,
      companies: account?.companies ?? [],
      me,
      can: (permission) => allowed.has(permission),
      company: data.company,
      units: data.units,
      members: data.members,
      announcements: data.announcements,
      at: (path) => `/orgs/${org}${path}`,
      filters,
      setFilters,
      quarters,
      unitFilter: filters.unitId === 'all' ? undefined : filters.unitId,
      prefs,
      setPrefs,
      person,
      personName: (id) => (id ? person(id)?.name ?? 'Someone who left' : 'Onboad'),
      unit,
    };
  }, [data, org, account, prefs, setPrefs, setFilters]);

  const names = useMemo<Names>(
    () => ({
      personName: (id) => value?.personName(id) ?? '',
      photoOf: (id) => value?.person(id)?.photo ?? null,
      unitTag: (id) => value?.unit(id),
    }),
    [value]
  );

  if (!value) {
    if (boot.error) {
      const missing = boot.error.status === 404;
      return (
        <div className="session-splash">
          <Empty
            icon={Building2}
            title={missing ? 'You are not in this company' : 'This company did not open'}
            action={missing ? <Button tone="ink" onClick={() => navigate('/choose-company', { replace: true })}>See your companies</Button> : <Button icon={RotateCw} onClick={boot.reload}>Try again</Button>}
          >
            {missing ? 'The address may be wrong, or someone removed your access.' : boot.error.message}
          </Empty>
        </div>
      );
    }
    return <Opening />;
  }
  return (
    <NamesContext.Provider value={names}>
      <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
    </NamesContext.Provider>
  );
};

export const useWorkspace = (): WorkspaceValue => {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return value;
};
