import React from 'react';
import { ClipboardCheck } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { approvalsFor } from '../../../lib/actions';
import { dateTime, money } from '../../../lib/format';
import { Badge, Empty, Notice, Page, Panel, Row, RowList, Segmented, useParam } from '../../../components/ui/kit';
import { ApprovalRows } from './ApprovalRows';

const Approvals: React.FC = () => {
  const { view, me, can, personName } = useWorkspace();
  const [kind, setKind] = useParam('kind', 'All');
  const all = approvalsFor(view, { me, can });
  const kinds = Array.from(new Set(all.map((a) => a.kind)));
  const shown = kind === 'All' ? all : all.filter((a) => a.kind === kind);

  // What this person asked for, so they can see where it has got to.
  const asked = [
    ...view.transactions.filter((t) => t.createdBy === me.id && t.status === 'submitted').map((t) => ({ id: t.id, title: `${t.counterparty}, ${t.memo}`, detail: `${t.ref}, ${money(t.amount, t.currency)}`, status: 'Submitted' })),
    ...view.expenseRequests.filter((r) => r.requestedBy === me.id && r.status !== 'paid').map((r) => ({ id: r.id, title: r.title, detail: `${money(r.amount)}${r.decidedBy ? `, decided by ${personName(r.decidedBy)}` : ''}`, status: r.status[0].toUpperCase() + r.status.slice(1) })),
    ...view.tasks.filter((t) => t.assigneeId === me.id && t.status === 'Review').map((t) => ({ id: t.id, title: t.title, detail: `With ${personName(t.reviewerId)}`, status: 'Review' })),
  ];
  const decisions = view.audit.filter((e) => e.by === me.id && (e.action === 'Approved' || e.action === 'Sent back')).slice(0, 6);

  return (
    <Page title="Approvals" lead="Everything that needs your yes or no. You never see your own requests here, because someone else has to decide those.">
      {kinds.length > 1 && (
        <Segmented label="Kind of approval" value={kind} onChange={setKind} options={[{ id: 'All', label: 'All', count: all.length }, ...kinds.map((k) => ({ id: k as string, label: k, count: all.filter((a) => a.kind === k).length }))]} />
      )}
      {shown.length === 0 ? (
        <Empty icon={ClipboardCheck} title="Nothing is waiting for you">Payments, expenses, pay, task reviews and shared messages will land here when they need a decision.</Empty>
      ) : (
        <Panel bare><ApprovalRows approvals={shown} /></Panel>
      )}
      {can('finance.approve') && all.some((a) => (a.amount ?? 0) > view.org.approvalThreshold) && (
        <Notice>Payments above {money(view.org.approvalThreshold)} need two people: one records it, another approves it.</Notice>
      )}
      <div className="ob-half">
        <Panel title="Things you asked for">
          {asked.length === 0 ? <p className="ob-muted">You have no open requests.</p> : (
            <RowList>{asked.map((a) => <Row key={a.id} title={a.title} detail={a.detail} end={<Badge>{a.status}</Badge>} />)}</RowList>
          )}
        </Panel>
        {can('audit.view') && (
          <Panel title="Your recent decisions">
            {decisions.length === 0 ? <p className="ob-muted">Nothing decided yet.</p> : (
              <RowList>{decisions.map((e) => <Row key={e.id} title={e.object} detail={dateTime(e.at)} end={<Badge tone={e.action === 'Approved' ? 'good' : 'warn'}>{e.action}</Badge>} />)}</RowList>
            )}
          </Panel>
        )}
      </div>
    </Page>
  );
};

export default Approvals;
