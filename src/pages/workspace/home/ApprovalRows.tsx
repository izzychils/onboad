import React, { useState } from 'react';
import { Check, Undo2 } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { call } from '../../../lib/api/client';
import type { WaitingItem } from '../../../types/api';
import { money } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { useAct } from '../../../components/ui/forms';
import { Button, Pill, Row, RowList } from '../../../components/ui/kit';
import { ReasonDialog } from '../../../components/ui/overlay';

/** Where each kind is decided. A budget cannot be sent back, only approved. */
const WAYS: Record<WaitingItem['kind'], { yes: (id: string) => string; no?: (id: string) => string }> = {
  Payment: { yes: (id) => `/transactions/${id}/approve`, no: (id) => `/transactions/${id}/reject` },
  Expense: { yes: (id) => `/expense-requests/${id}/approve`, no: (id) => `/expense-requests/${id}/decline` },
  Budget: { yes: (id) => `/budgets/${id}/approve` },
  'Task review': { yes: (id) => `/tasks/${id}/move`, no: (id) => `/tasks/${id}/move` },
};

/** Approve in place, or send back with a reason. Used on Home and Approvals. */
export const ApprovalRows: React.FC<{ items: WaitingItem[] }> = ({ items }) => {
  const { at } = useWorkspace();
  const { to } = useOrgPath();
  const { act, busy } = useAct();
  const [back, setBack] = useState<WaitingItem | null>(null);

  const approve = ({ id, kind, version }: WaitingItem) => act(() => call('POST', at(WAYS[kind].yes(id)), kind === 'Task review' ? { version, status: 'Done' } : { version }));
  const sendBack = ({ id, kind, version }: WaitingItem, reason: string) =>
    act(() => call('POST', at(WAYS[kind].no?.(id) ?? ''), kind === 'Task review' ? { version, status: 'Doing', reason } : { version, reason }));

  return (
    <>
      <RowList label="Waiting for your approval">
        {items.map((item) => (
          <Row
            key={item.kind + item.id}
            title={item.title}
            detail={[item.ref, item.detail].filter(Boolean).join(', ')}
            to={to(item.link)}
            end={
              <>
                {typeof item.amount === 'number' && <strong className="ob-num ob-approval-amount">{money(item.amount)}</strong>}
                <span className="ob-hide-small"><Pill>{item.kind}</Pill></span>
                {WAYS[item.kind].no && <Button size="sm" tone="quiet" icon={Undo2} disabled={busy} aria-label={`Send back ${item.title}`} title="Send back" onClick={() => setBack(item)} />}
                <Button size="sm" icon={Check} disabled={busy} aria-label={`Approve ${item.title}`} onClick={() => void approve(item)}>Approve</Button>
              </>
            }
          />
        ))}
      </RowList>
      <ReasonDialog open={back !== null} onClose={() => setBack(null)} title="Send this back?" note={back?.title ?? ''} confirm="Send back" onConfirm={(reason) => back && void sendBack(back, reason)} />
    </>
  );
};
