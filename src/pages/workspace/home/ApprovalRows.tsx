import React, { useState } from 'react';
import { Check, Undo2 } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import type { Approval } from '../../../lib/actions';
import { money } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { Button, Pill, Row, RowList } from '../../../components/ui/kit';
import { ReasonDialog } from '../../../components/ui/overlay';

/** Approve in place, or send back with a reason. Used on Home and Approvals. */
export const ApprovalRows: React.FC<{ approvals: Approval[] }> = ({ approvals }) => {
  const { act } = useWorkspace();
  const { to } = useOrgPath();
  const [back, setBack] = useState<Approval | null>(null);
  return (
    <>
      <RowList label="Waiting for your approval">
        {approvals.map((item) => (
          <Row
            key={item.kind + item.id}
            title={item.title}
            detail={item.detail}
            to={to(item.link)}
            end={
              <>
                {item.amount !== undefined && <strong className="ob-num ob-approval-amount">{money(item.amount)}</strong>}
                <span className="ob-hide-small"><Pill>{item.kind}</Pill></span>
                {item.reject && <Button size="sm" tone="quiet" icon={Undo2} aria-label={`Send back ${item.title}`} title="Send back" onClick={() => setBack(item)} />}
                <Button size="sm" icon={Check} aria-label={`Approve ${item.title}`} onClick={() => act('Approved', item.title, item.approve, 'Approved')}>Approve</Button>
              </>
            }
          />
        ))}
      </RowList>
      <ReasonDialog open={back !== null} onClose={() => setBack(null)} title="Send this back?" note={back?.title ?? ''} confirm="Send back" onConfirm={(reason) => back?.reject && act('Sent back', back.title, back.reject(reason), 'Sent back with your reason')} />
    </>
  );
};
