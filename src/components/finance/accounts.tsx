import React, { useMemo } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useApi } from '../../lib/api/query';
import type { Account, ID } from '../../types/api';

/** The chart of accounts. Some roles may not read it, and then it is empty. */
export const useAccounts = () => {
  const { at } = useWorkspace();
  const page = useApi<Account[]>(at('/accounts'));
  return useMemo(() => {
    const accounts = page.data ?? [];
    const byId = new Map(accounts.map((a) => [a.id, a]));
    return {
      accounts,
      banks: accounts.filter((a) => a.isBank && a.active),
      account: (id?: ID | null) => (id ? byId.get(id) : undefined),
      accountName: (id?: ID | null) => (id && byId.get(id)?.name) || 'Category',
      loading: page.loading && !page.data,
      page,
      /** The backend keeps the list from this role, so nothing can be chosen. */
      hidden: page.error?.status === 403,
    };
    // A new answer always brings a new data, loading or error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.data, page.loading, page.error]);
};

export type AccountUse = 'in' | 'out' | 'cost' | 'income';

const fits = (a: Account, use: AccountUse, keep: ID[]): boolean => {
  if (keep.includes(a.id)) return true;
  if (!a.active) return false;
  // Money above what an invoice owes is kept for the customer on this account.
  if (use === 'in' && a.systemRole === 'paid_in_advance') return true;
  if (!a.canChoose) return false;
  if (use === 'cost') return a.type === 'direct_cost' || a.type === 'expense';
  if (use === 'income') return a.type === 'revenue' || a.type === 'other_income';
  return use === 'out' || a.type !== 'expense';
};

/** What people may choose, under the headings of the chart of accounts. */
export const AccountOptions: React.FC<{ accounts: Account[]; use: AccountUse; keep?: ID[] }> = ({ accounts, use, keep = [] }) => {
  const allowed = accounts.filter((a) => fits(a, use, keep));
  const groups = Array.from(new Set(allowed.map((a) => a.group)));
  return <>{groups.map((g) => <optgroup key={g} label={g}>{allowed.filter((a) => a.group === g).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>)}</>;
};
