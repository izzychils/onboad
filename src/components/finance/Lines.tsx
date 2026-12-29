import React from 'react';
import { BookText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../../context/WorkspaceContext';
import { query } from '../../lib/api/client';
import { usePages } from '../../lib/api/query';
import type { AccountType, LedgerLine, LedgerPage, Receivables } from '../../types/api';
import { day, money } from '../../lib/format';
import { useOrgPath } from '../../lib/hooks';
import { Bars } from '../ui/charts';
import { DataTable, type Column } from '../ui/DataTable';
import { More, Waiting } from '../ui/forms';
import { Empty } from '../ui/kit';
import { Drawer } from '../ui/overlay';

export const TYPE_LABEL: Record<AccountType, string> = { asset: 'What we have', liability: 'What we owe', equity: "Owners' money", revenue: 'Revenue', other_income: 'Other income', direct_cost: 'Direct cost', expense: 'Expense' };

/** Where a ledger line came from, when that has a page of its own. */
const sourceLink = (l: LedgerLine): string | null => {
  if (!l.sourceId) return null;
  if (l.source === 'Transaction') return `finance/transactions?open=${l.sourceId}`;
  if (l.source === 'Invoice' || l.source === 'Credit note' || l.source === 'Revenue recognition') return `finance/invoices/${l.sourceId}`;
  return null;
};

/** The ledger lines behind one figure. */
export const LinesDrawer: React.FC<{ title: string; note?: string; account: string; unit?: string; from?: string; to?: string; onClose: () => void; children?: React.ReactNode; footer?: React.ReactNode }> = ({ title, note, account, unit: unitId, from, to: until, onClose, children, footer }) => {
  const { at, unit } = useWorkspace();
  const { to } = useOrgPath();
  const page = usePages<LedgerLine, LedgerPage>(account ? at(`/ledger/lines${query({ account, unit: unitId, from, to: until })}`) : null, (a) => a.lines);
  const columns: Column<LedgerLine>[] = [
    { id: 'date', label: 'Date', cell: (l) => day(l.date), sort: (l) => l.date },
    { id: 'memo', label: 'What', cell: (l) => { const link = sourceLink(l); return <span className="ob-cell-two">{link ? <Link className="ob-link" to={to(link)}>{l.memo}</Link> : l.memo}<small>{[l.source, unit(l.unitId)?.name].filter(Boolean).join(', ')}</small></span>; } },
    { id: 'in', label: 'Debit', align: 'end', cell: (l) => (l.debit ? money(l.debit) : ''), sort: (l) => l.debit },
    { id: 'out', label: 'Credit', align: 'end', cell: (l) => (l.credit ? money(l.credit) : ''), sort: (l) => l.credit },
  ];
  return (
    <Drawer open={Boolean(account)} onClose={onClose} title={title} note={note} wide footer={footer}>
      {children}
      <Waiting of={page}>
        {page.data && <p className="ob-muted">Debits {money(page.data.totals.debit)}, credits {money(page.data.totals.credit)}</p>}
        <DataTable label={title} rows={page.rows} columns={columns} rowId={(l) => `${l.entryId}-${l.lineNo}`} pageSize={25} empty={<Empty icon={BookText} title="Nothing here yet">Lines appear when something is posted.</Empty>} />
        <More of={page} />
      </Waiting>
    </Drawer>
  );
};

/** What customers owe, by how late it is. */
const LATE: Array<[keyof Receivables['totals'], string]> = [['notDue', 'Not due yet'], ['days1to30', '1 to 30 days'], ['days31to60', '31 to 60 days'], ['days61to90', '61 to 90 days'], ['over90', 'Over 90 days']];
export const LateBars: React.FC<{ of: Receivables }> = ({ of }) => (
  <Bars format={money} rows={LATE.map(([id, label], i) => ({ id, label, value: of.totals[id], color: i === 0 ? 'var(--series-rest)' : 'var(--series-ink)' }))} />
);
