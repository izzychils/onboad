import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Landmark, Link2, Tags, Undo2, Upload, X } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import type { BankRow } from '../../../types/workspace';
import { excludeRow, linkRow, unlinkRow } from '../../../lib/actions';
import { matchable, signedAmount, suggestMatches } from '../../../lib/finance';
import { day, money, plural } from '../../../lib/format';
import { useOrgPath } from '../../../lib/hooks';
import { TxForm } from '../../../components/finance/TxParts';
import { Badge, Button, Empty, LinkButton, Notice, Page, Panel, SearchBox, Segmented, Stat, Stats, Tick, useParam } from '../../../components/ui/kit';
import { ReasonDialog } from '../../../components/ui/overlay';

const Reconciliation: React.FC = () => {
  const { view, can, act, bankOf } = useWorkspace();
  const { to } = useOrgPath();
  const banks = view.accounts.filter((a) => a.isBank && view.bankImports.some((i) => i.accountId === a.id));
  const [accountId, setAccountId] = useParam('account', banks[0]?.id ?? '');
  const [state, setState] = useParam('state', 'unmatched');
  const [picked, setPicked] = useState('');
  const [ticked, setTicked] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [excluding, setExcluding] = useState(false);
  const [recording, setRecording] = useState(false);
  const mayWork = can('finance.record');

  const rows = view.bankRows.filter((r) => r.accountId === accountId).sort((a, b) => b.date.localeCompare(a.date));
  const shown = rows.filter((r) => r.status === state);
  const row = shown.find((r) => r.id === picked) ?? shown[0];
  useEffect(() => { setTicked([]); setQuery(''); }, [row?.id]);

  const pool = useMemo(() => matchable(view, accountId), [view, accountId]);
  const suggestions = row && row.status === 'unmatched' ? suggestMatches(row, pool) : [];
  const text = query.trim().toLowerCase();
  const found = text ? pool.filter((t) => `${t.ref} ${t.counterparty} ${t.memo} ${t.amount / 100}`.toLowerCase().includes(text)).slice(0, 8) : [];
  const total = pool.filter((t) => ticked.includes(t.id)).reduce((n, t) => n + signedAmount(t, accountId), 0);
  const gap = row ? row.amount - total : 0;

  const statement = view.bankImports.filter((i) => i.accountId === accountId).sort((a, b) => b.importedAt.localeCompare(a.importedAt))[0];
  const books = bankOf(accountId);
  const count = (s: BankRow['status']) => rows.filter((r) => r.status === s).length;
  const account = banks.find((b) => b.id === accountId);
  const toggle = (id: string) => setTicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const link = (ids: string[], how: string) => row && act('Matched a bank line', `${row.narration} (${how})`, linkRow(row.id, ids), 'Matched');

  if (!account) return <Page title="Bank matching"><Empty icon={Landmark} title="No statements yet" action={can('finance.import') && <LinkButton to={to('finance/import')} icon={Upload}>Import a statement</LinkButton>}>Import a bank or Paystack file to compare it with your books.</Empty></Page>;

  return (
    <Page title="Bank matching" lead="Compare what the bank says with what you recorded. Onboad suggests, and a person decides." aside={can('finance.import') && <LinkButton to={to('finance/import')} icon={Upload}>Import a statement</LinkButton>}>
      <Segmented label="Account" value={accountId} onChange={(id) => { setAccountId(id); setPicked(''); }} options={banks.map((b) => ({ id: b.id, label: b.name, count: view.bankRows.filter((r) => r.accountId === b.id && r.status === 'unmatched').length }))} />
      <Stats>
        <Stat label="Statement says" value={money(statement.closingBalance, account.currency)} note={`Closing balance, ${statement.fileName}`} />
        <Stat label="Your books say" value={money(books, account.currency)} note="Posted up to today" />
        <Stat label="Difference" value={money(statement.closingBalance - books, account.currency)} note={statement.closingBalance === books ? 'They agree' : `${plural(count('unmatched'), 'bank line')} to explain, plus items after the statement`} />
        <Stat label="Matched" value={rows.length ? `${Math.round((count('matched') / rows.length) * 100)}%` : 'N/A'} note={`${count('matched')} of ${rows.length} lines`} />
      </Stats>
      <Segmented label="Lines" value={state} onChange={(s) => { setState(s); setPicked(''); }} options={[{ id: 'unmatched', label: 'To match', count: count('unmatched') }, { id: 'matched', label: 'Matched', count: count('matched') }, { id: 'excluded', label: 'Left out', count: count('excluded') }]} />
      {!row ? (
        <Empty icon={Check} title={state === 'unmatched' ? 'Every line is explained' : 'Nothing here'}>{state === 'unmatched' ? 'The statement and your books tell the same story.' : 'Lines appear here as you work.'}</Empty>
      ) : (
        <div className="ob-match">
          <Panel title="Bank lines">
            <ul className="ob-match-lines">
              <AnimatePresence initial={false}>
                {shown.map((r) => (
                  <motion.li key={r.id} layout exit={{ opacity: 0, x: 40, height: 0 }} transition={{ duration: 0.28 }}>
                    <button type="button" aria-pressed={r.id === row.id} className={r.id === row.id ? 'is-on' : ''} onClick={() => setPicked(r.id)}>
                      <span>{r.narration}<small>{day(r.date)}{r.reference && `, ${r.reference}`}</small></span>
                      <strong className={`ob-num ${r.amount > 0 ? 'ob-in' : ''}`}>{r.amount > 0 ? '+' : ''}{money(r.amount, account.currency)}</strong>
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </Panel>
          <Panel title={row.status === 'unmatched' ? 'What is it?' : row.status === 'matched' ? 'Matched to' : 'Left out'} note={row.narration}>
            <AnimatePresence mode="wait">
              <motion.div key={row.id} inherit={false} className="ob-column" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                {row.status === 'unmatched' && (
                  <>
                    {suggestions.length === 0 && !text && <p className="ob-muted">Nothing in your books looks like this line. Record it, search for it, or leave it out with a reason.</p>}
                    {suggestions.map((s) => (
                      <article key={s.tx.id} className={`ob-suggest ${ticked.includes(s.tx.id) ? 'is-on' : ''}`}>
                        <header><Badge>{s.confidence}</Badge><span className="ob-muted">{s.reasons.join(', ')}</span></header>
                        <div>
                          <span>{s.tx.counterparty}<small>{s.tx.ref}, {s.tx.memo}, {day(s.tx.postingDate)}</small></span>
                          <strong className="ob-num">{money(signedAmount(s.tx, accountId), account.currency)}</strong>
                        </div>
                        {mayWork && (signedAmount(s.tx, accountId) === row.amount
                          ? <Button size="sm" tone="ink" icon={Link2} onClick={() => link([s.tx.id], s.reasons.join(', '))}>Match</Button>
                          : <Button size="sm" onClick={() => toggle(s.tx.id)}>{ticked.includes(s.tx.id) ? 'Remove from group' : 'Add to a group'}</Button>)}
                      </article>
                    ))}
                    {mayWork && (
                      <>
                        <SearchBox value={query} onChange={setQuery} placeholder="Find a transaction yourself" />
                        {found.length > 0 && <ul className="ob-pick">{found.map((t) => <li key={t.id}><Tick checked={ticked.includes(t.id)} onChange={() => toggle(t.id)} label={t.ref} /><span>{t.counterparty}<small>{t.ref}, {t.memo}</small></span><span className="ob-num">{money(signedAmount(t, accountId), account.currency)}</span></li>)}</ul>}
                        {text && found.length === 0 && <p className="ob-muted">No posted transaction matches that.</p>}
                        {ticked.length > 0 && <Notice tone={gap ? 'warn' : 'good'} action={<Button size="sm" tone="ink" disabled={gap !== 0} onClick={() => link(ticked, 'group')}>Match {ticked.length}</Button>}>{gap ? `${money(Math.abs(gap), account.currency)} still unexplained` : 'These add up exactly'}</Notice>}
                        <div className="ob-actions">
                          <Button icon={Tags} onClick={() => setRecording(true)}>Record it now</Button>
                          <Button tone="quiet" icon={X} onClick={() => setExcluding(true)}>Leave it out</Button>
                        </div>
                      </>
                    )}
                  </>
                )}
                {row.status === 'matched' && (
                  <>
                    {row.payrollRunId && <p>Staff pay for {row.payrollRunId.replace('pr-', '')}. Individual amounts stay in Payroll.</p>}
                    {view.transactions.filter((t) => row.txIds.includes(t.id)).map((t) => <article key={t.id} className="ob-suggest"><div><span>{t.counterparty}<small>{t.ref}, {t.memo}</small></span><strong className="ob-num">{money(signedAmount(t, accountId), account.currency)}</strong></div></article>)}
                    {mayWork && <div><Button icon={Undo2} onClick={() => act('Removed a bank match', row.narration, unlinkRow(row.id), 'Match removed')}>Undo match</Button></div>}
                  </>
                )}
                {row.status === 'excluded' && (
                  <>
                    <Notice>{row.reason}</Notice>
                    {mayWork && <div><Button icon={Undo2} onClick={() => act('Brought back a bank line', row.narration, unlinkRow(row.id), 'Back in the list')}>Bring it back</Button></div>}
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </Panel>
        </div>
      )}
      {row && (
        <TxForm
          key={row.id}
          open={recording}
          onClose={() => setRecording(false)}
          title="Record this bank line"
          preset={{ kind: row.amount > 0 ? 'receipt' : 'payment', amount: Math.abs(row.amount), bankAccountId: accountId, occurredAt: `${row.date}T09:00:00Z`, postingDate: row.date, externalRef: row.reference, memo: row.narration, counterparty: row.amount < 0 ? account.name : '' }}
          after={(data, id) => {
            // Something waiting for approval is matched later, once it is posted.
            const saved = data.transactions.find((t) => t.id === id);
            if (saved?.status !== 'posted' || signedAmount(saved, accountId) !== row.amount) return data;
            return { ...data, bankRows: data.bankRows.map((r) => (r.id === row.id ? { ...r, status: 'matched', txIds: [id] } : r)), transactions: data.transactions.map((t) => (t.id === id ? { ...t, status: 'reconciled' } : t)) };
          }}
        />
      )}
      <ReasonDialog open={excluding} onClose={() => setExcluding(false)} title="Leave this line out?" note="It stays on the statement and in this list with your reason, but it will not count in your books." confirm="Leave it out" onConfirm={(reason) => row && act('Left out a bank line', `${row.narration}: ${reason}`, excludeRow(row.id, reason), 'Left out, with your reason')} />
    </Page>
  );
};

export default Reconciliation;
