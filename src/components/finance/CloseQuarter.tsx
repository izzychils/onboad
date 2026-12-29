import React, { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { call } from '../../lib/api/client';
import { useApi } from '../../lib/api/query';
import type { CloseCheck } from '../../types/api';
import { money, quarterLabel, quarterOf, today } from '../../lib/format';
import { FormDialog, Waiting, useForm } from '../ui/forms';
import { Button, Field, Notice, Panel, Row, RowList, TextArea } from '../ui/kit';

/** What stands in the way, then a note, then a second press. A closed quarter never opens again. */
const CloseDialog: React.FC<{ quarter: string; onClose: () => void }> = ({ quarter, onClose }) => {
  const { at } = useWorkspace();
  const form = useForm();
  const [note, setNote] = useState('');
  const [sure, setSure] = useState(false);
  const check = useApi<CloseCheck>(quarter ? at(`/periods/${quarter}/close-check`) : null);
  useEffect(() => { setNote(''); setSure(false); }, [quarter]);

  const found = check.data;
  const debit = found?.trialBalance.reduce((n, r) => n + r.debit, 0) ?? 0;
  const credit = found?.trialBalance.reduce((n, r) => n + r.credit, 0) ?? 0;
  const save = async () => {
    if (!found) return;
    if (found.warnings.length > 0 && !note.trim()) return form.refuse('Add a note that explains why it is fine to close anyway.', 'note');
    if (!sure) return setSure(true);
    if (await form.submit(() => call('POST', at(`/periods/${quarter}/close`), note.trim() ? { note: note.trim() } : {}))) onClose();
    else setSure(false);
  };
  const label = quarter ? quarterLabel(quarter) : '';

  return (
    <FormDialog open={Boolean(quarter)} onClose={onClose} title={`Close ${label}`} note="After this, nothing can be posted, changed or taken back in this quarter." form={form} save={sure ? `Yes, close ${label} for good` : 'Close the quarter'} danger={sure} disabled={!found?.canClose} onSave={() => void save()}>
      <Waiting of={check}>
        {found && (
          <>
            <RowList>
              {found.problems.map((p) => <Row key={p.code + p.message} lead={<AlertCircle size={18} aria-hidden />} title={p.message} detail={p.refs.length ? p.refs.join(', ') : 'This has to be sorted out first'} />)}
              {found.warnings.map((w) => <Row key={w.code + w.message} lead={<AlertTriangle size={18} aria-hidden />} title={w.message} detail={w.refs.length ? w.refs.join(', ') : 'You can close with a note'} />)}
              <Row lead={debit === credit ? <CheckCircle2 size={18} aria-hidden /> : <AlertCircle size={18} aria-hidden />} title={debit === credit ? 'The trial balance adds up' : 'The trial balance does not add up'} detail={`Debits ${money(debit)}, credits ${money(credit)}`} />
            </RowList>
            {found.canClose && (
              <div className="ob-form" style={{ marginTop: '1rem' }}>
                <Field label={found.warnings.length ? 'Why it is fine to close' : 'Note, if you want one'} wide error={form.errorOf('note')}><TextArea value={note} maxLength={300} onChange={(e) => { setNote(e.target.value); setSure(false); }} /></Field>
              </div>
            )}
            {sure && <Notice tone="warn">This cannot be undone. Press the button once more to close {label}.</Notice>}
          </>
        )}
      </Waiting>
    </FormDialog>
  );
};

export const ClosingPanel: React.FC = () => {
  const { can, me, company, quarters } = useWorkspace();
  const [closing, setClosing] = useState('');
  const now = quarterOf(today());
  const may = can('finance.close') && me.unitIds === 'all';
  const first = company.openingDate ? quarterOf(company.openingDate) : '';
  const open = quarters.filter((q) => q < now && q >= first && !company.closedQuarters.includes(q)).sort();
  return (
    <Panel title="Closing a quarter" note="A closed quarter cannot change, so its figures stay as you reported them">
      <RowList>
        {open.map((q) => <Row key={q} title={quarterLabel(q)} detail="Still open" end={may && <Button size="sm" onClick={() => setClosing(q)}>Check and close</Button>} />)}
        {[...company.closedQuarters].sort().reverse().map((q) => <Row key={q} lead={<CheckCircle2 size={18} aria-hidden />} title={quarterLabel(q)} detail="Closed" />)}
      </RowList>
      <p className="ob-muted" style={{ marginTop: '0.9rem' }}>{quarterLabel(now)} can be closed when it is over.</p>
      <CloseDialog quarter={closing} onClose={() => setClosing('')} />
    </Panel>
  );
};
