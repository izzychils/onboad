import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Landmark, Link2, Tags, Undo2, Upload, X } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { call, query } from '../../../lib/api/client';
import { useApi, usePages } from '../../../lib/api/query';
import type { BankRow, BankRowsPage, BankSummary, Suggestion, Transaction, TransactionsPage } from '../../../types/api';
import { day, money, plural } from '../../../lib/format';
import { useOrgPath, useSettled } from '../../../lib/hooks';
import { useAccounts } from '../../../components/finance/accounts';
import { TxForm } from '../../../components/finance/TxParts';
import { More, Waiting, useAct } from '../../../components/ui/forms';
import { Badge, Button, Empty, LinkButton, Notice, Page, Panel, SearchBox, Segmented, Stat, Stats, Tick, useParam } from '../../../components/ui/kit';
import { ReasonDialog } from '../../../components/ui/overlay';

/** Money out of this account is a minus, as on the statement. */
const signed = (t: Transaction, accountId: string) => (t.kind === 'receipt' || (t.kind === 'transfer' && t.toAccountId === accountId) ? t.amount : -t.amount);

interface Pick { id: string; ref: string; who: string; amount: number }

const Reconciliation: React.FC = () => {
  const { at, me, can } = useWorkspace();
  const { to } = useOrgPath();
  const { banks, loading } = useAccounts();
  const { act, busy } = useAct();
  const [chosen, setAccountId] = useParam('account');
  const [state, setState] = useParam('state', 'unmatched');
  const [picked, setPicked] = useState('');
  const [ticked, setTicked] = useState<Pick[]>([]);
  const [text, setText] = useState('');
  const [excluding, setExcluding] = useState(false);
  const [recording, setRecording] = useState(false);
  const mayWork = can('finance.record');
  const whole = me.unitIds === 'all';

  const account = banks.find((b) => b.id === chosen) ?? banks[0];
  const accountId = account?.id ?? '';
  const ready = whole && accountId !== '';
  const summary = useApi<BankSummary>(ready ? at(`/bank/accounts/${accountId}/summary`) : null, { keep: true }).data;
  const page = usePages<BankRow, BankRowsPage>(ready ? at(`/bank/rows${query({ account: accountId, status: state })}`) : null, (a) => a.rows);
  const shown = page.rows.filter((r) => r.accountId === accountId && r.status === state);
  const row = shown.find((r) => r.id === picked) ?? shown[0];
  useEffect(() => { setTicked([]); setText(''); }, [row?.id]);

  const suggestions = useApi<Suggestion[]>(row?.status === 'unmatched' ? at(`/bank/rows/${row.id}/suggestions`) : null);
  const q = useSettled(text.trim(), 300);
  // Posted and not matched yet. A transfer is on two statements, so it can show once more.
  const search = useApi<TransactionsPage>(row && q ? at(`/transactions${query({ account: accountId, q, limit: 50 })}`) : null).data;
  const found = (search?.transactions ?? []).filter((t) => t.kind !== 'reversal' && (t.status === 'posted' || (t.status === 'reconciled' && t.kind === 'transfer'))).slice(0, 8);
  const gap = row ? row.amount - ticked.reduce((n, t) => n + t.amount, 0) : 0;
  const toggle = (item: Pick) => setTicked((prev) => (prev.some((t) => t.id === item.id) ? prev.filter((t) => t.id !== item.id) : [...prev, item]));
  const isOn = (id: string) => ticked.some((t) => t.id === id);

  const show = (value: number) => money(value, account?.currency);
  const step = (path: string, body: object = {}) => row && act(() => call<BankRow>('POST', at(`/bank/rows/${row.id}/${path}`), { version: row.version, ...body }));
  const importLink = can('finance.import') && whole && <LinkButton to={to('finance/import')} icon={Upload}>Import a statement</LinkButton>;

  if (!whole) return <Page title="Bank matching"><Empty icon={Landmark} title="This needs every unit">A bank account belongs to the whole company, so only people who see every unit can open this.</Empty></Page>;
  if (!account) return <Page title="Bank matching">{loading ? <Waiting of={{ loading, reload: () => undefined }} /> : <Empty icon={Landmark} title="No bank account yet">Add an account that holds money under Accounts.</Empty>}</Page>;

  return (
    <Page title="Bank matching" lead="Compare what the bank says with what you recorded. Onboad suggests, and a person decides." aside={importLink}>
      <Segmented label="Account" value={accountId} onChange={(id) => { setAccountId(id); setPicked(''); }} options={banks.map((b) => ({ id: b.id, label: b.name }))} />
      {summary && summary.lines > 0 && (
        <Stats>
          <Stat label="Statement says" value={money(summary.statement, summary.currency)} note={plural(summary.lines, 'line')} />
          <Stat label="Your books say" value={money(summary.books, summary.currency)} note="Posted so far" />
          <Stat label="Difference" value={money(summary.difference, summary.currency)} note={summary.difference === 0 ? <span className="ob-in">They agree</span> : `${plural(summary.unmatched, 'bank line')} to explain`} />
          <Stat label="Dealt with" value={`${Math.round(summary.doneShare)}%`} note={`${summary.matched} matched, ${summary.excluded} left out`} />
        </Stats>
      )}
      <Segmented label="Lines" value={state} onChange={(s) => { setState(s); setPicked(''); }} options={[{ id: 'unmatched', label: 'To match', count: summary?.unmatched }, { id: 'matched', label: 'Matched', count: summary?.matched }, { id: 'excluded', label: 'Left out', count: summary?.excluded }]} />
      <Waiting of={page}>
        {!row ? (
          summary?.lines === 0
            ? <Empty icon={Landmark} title="No statement for this account yet" action={importLink}>Import a bank or Paystack file to compare it with your books.</Empty>
            : <Empty icon={Check} title={state === 'unmatched' ? 'Every line is explained' : 'Nothing here'}>{state === 'unmatched' ? 'Nothing on the statement is waiting for you.' : 'Lines appear here as you work.'}</Empty>
        ) : (
          <div className="ob-match">
            <Panel title="Bank lines">
              <ul className="ob-match-lines">
                <AnimatePresence initial={false}>
                  {shown.map((r) => (
                    <motion.li key={r.id} layout exit={{ opacity: 0, x: 40, height: 0 }} transition={{ duration: 0.28 }}>
                      <button type="button" aria-pressed={r.id === row.id} className={r.id === row.id ? 'is-on' : ''} onClick={() => setPicked(r.id)}>
                        <span>{r.narration}<small>{day(r.date)}{r.reference && `, ${r.reference}`}</small></span>
                        <strong className={`ob-num ${r.amount > 0 ? 'ob-in' : ''}`}>{r.amount > 0 ? '+' : ''}{show(r.amount)}</strong>
                      </button>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              <More of={page} />
            </Panel>
            <Panel title={row.status === 'unmatched' ? 'What is it?' : row.status === 'matched' ? 'Matched to' : 'Left out'} note={row.narration}>
              <AnimatePresence mode="wait">
                <motion.div key={row.id} inherit={false} className="ob-column" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                  {row.status === 'unmatched' && (
                    <>
                      <Waiting of={suggestions} rows={2}>
                        {suggestions.data?.length === 0 && !text && <p className="ob-muted">Nothing in your books looks like this line. Record it, search for it, or leave it out with a reason.</p>}
                        {suggestions.data?.map((s) => (
                          <article key={s.transactionId} className={`ob-suggest ${isOn(s.transactionId) ? 'is-on' : ''}`}>
                            <header><Badge>{s.confidence}</Badge><span className="ob-muted">{s.reasons.join(', ')}</span></header>
                            <div><span>{s.counterparty}<small>{s.ref}, {day(s.date)}</small></span><strong className="ob-num">{show(s.amount)}</strong></div>
                            {mayWork && (s.amount === row.amount
                              ? <Button size="sm" tone="ink" icon={Link2} disabled={busy} onClick={() => void step('match', { transactionIds: [s.transactionId] })}>Match</Button>
                              : <Button size="sm" onClick={() => toggle({ id: s.transactionId, ref: s.ref, who: s.counterparty, amount: s.amount })}>{isOn(s.transactionId) ? 'Remove from group' : 'Add to a group'}</Button>)}
                          </article>
                        ))}
                      </Waiting>
                      {mayWork && (
                        <>
                          <SearchBox value={text} onChange={setText} placeholder="Find a transaction yourself" />
                          {found.length > 0 && <ul className="ob-pick">{found.map((t) => <li key={t.id}><Tick checked={isOn(t.id)} onChange={() => toggle({ id: t.id, ref: t.ref, who: t.counterparty, amount: signed(t, accountId) })} label={t.ref} /><span>{t.counterparty}<small>{[t.ref, t.memo].filter(Boolean).join(', ')}</small></span><span className="ob-num">{show(signed(t, accountId))}</span></li>)}</ul>}
                          {q && search && found.length === 0 && <p className="ob-muted">No posted transaction matches that.</p>}
                          {ticked.length > 0 && <Notice tone={gap ? 'warn' : 'good'} action={<Button size="sm" tone="ink" disabled={gap !== 0 || busy} onClick={() => void step('match', { transactionIds: ticked.map((t) => t.id) })}>Match {ticked.length}</Button>}>{ticked.map((t) => t.ref).join(', ')}. {gap ? `${show(Math.abs(gap))} still unexplained` : 'These add up exactly'}</Notice>}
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
                      {row.matches.map((m) => <article key={m.transactionId || m.ref} className="ob-suggest"><div><span>{m.counterparty}<small>{m.ref}</small></span><strong className="ob-num">{show(m.amount)}</strong></div>{m.transactionId && <LinkButton size="sm" to={to(`finance/transactions?open=${m.transactionId}`)}>See the transaction</LinkButton>}</article>)}
                      {mayWork && <div><Button icon={Undo2} disabled={busy} onClick={() => void step('unmatch')}>Undo match</Button></div>}
                    </>
                  )}
                  {row.status === 'excluded' && (
                    <>
                      <Notice>{row.reason}</Notice>
                      {mayWork && <div><Button icon={Undo2} disabled={busy} onClick={() => void step('unmatch')}>Bring it back</Button></div>}
                    </>
                  )}
                </motion.div>
              </AnimatePresence>
            </Panel>
          </div>
        )}
      </Waiting>
      {row && mayWork && (
        <TxForm
          key={row.id}
          open={recording}
          onClose={() => setRecording(false)}
          title="Record this bank line"
          forBankRow={row.id}
          preset={{ kind: row.amount > 0 ? 'receipt' : 'payment', amount: Math.abs(row.amount), bankAccountId: accountId, occurredAt: `${row.date}T09:00:00Z`, externalRef: row.reference, memo: row.narration, counterparty: row.amount < 0 ? account.name : '' }}
        />
      )}
      <ReasonDialog open={excluding} onClose={() => setExcluding(false)} title="Leave this line out?" note="It stays on the statement and in this list with your reason, but it will not count in your books." confirm="Leave it out" onConfirm={(reason) => void step('exclude', { reason })} />
    </Page>
  );
};

export default Reconciliation;
