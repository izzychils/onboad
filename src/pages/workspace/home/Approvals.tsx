import React from 'react';
import { ClipboardCheck } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { useApi } from '../../../lib/api/query';
import type { Approvals as ApprovalsData } from '../../../types/api';
import { dateTime, money } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { Waiting } from '../../../components/ui/forms';
import { Badge, Empty, Notice, Page, Panel, Row, RowList, Segmented, useParam } from '../../../components/ui/kit';
import { ApprovalRows } from './ApprovalRows';

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const Approvals: React.FC = () => {
  const { at, can, company } = useWorkspace();
  const { to } = useOrgPath();
  const [kind, setKind] = useParam('kind', 'All');
  const page = useApi<ApprovalsData>(at('/approvals'));
  const { waiting = [], asked = [], decided = [] } = page.data ?? {};
  const kinds = Array.from(new Set(waiting.map((a) => a.kind)));
  const shown = kind === 'All' ? waiting : waiting.filter((a) => a.kind === kind);
  const limit = company.approvalThreshold;

  return (
    <Page title="Approvals" lead="Everything that needs your yes or no. You never see your own requests here, because someone else has to decide those.">
      <Waiting of={page}>
        {kinds.length > 1 && (
          <Segmented label="Kind of approval" value={kind} onChange={setKind} options={[{ id: 'All', label: 'All', count: waiting.length }, ...kinds.map((k) => ({ id: k as string, label: k, count: waiting.filter((a) => a.kind === k).length }))]} />
        )}
        {shown.length === 0 ? (
          <Empty icon={ClipboardCheck} title="Nothing is waiting for you">Payments, expenses, budgets and task reviews will land here when they need a decision.</Empty>
        ) : (
          <Panel bare><ApprovalRows items={shown} /></Panel>
        )}
        {can('finance.approve') && limit !== undefined && waiting.some((a) => a.kind === 'Payment' && (a.amount ?? 0) > limit) && (
          <Notice>Payments above {money(limit)} need two people: one records it, another approves it.</Notice>
        )}
        <div className="ob-half">
          <Panel title="Things you asked for">
            {asked.length === 0 ? <p className="ob-muted">You have no open requests.</p> : (
              <RowList>{asked.map((a) => <Row key={a.kind + a.id} title={a.title} detail={[a.ref, typeof a.amount === 'number' && money(a.amount), a.detail].filter(Boolean).join(', ')} to={to(a.link)} end={<Badge>{sentence(a.status)}</Badge>} />)}</RowList>
            )}
          </Panel>
          <Panel title="Your recent decisions">
            {decided.length === 0 ? <p className="ob-muted">Nothing decided yet.</p> : (
              <RowList>{decided.slice(0, 8).map((e) => <Row key={e.id} title={e.object} detail={dateTime(e.at)} end={<Badge tone={/^Approved/.test(e.action) ? 'good' : 'warn'}>{e.action}</Badge>} />)}</RowList>
            )}
          </Panel>
        </div>
      </Waiting>
    </Page>
  );
};

export default Approvals;
