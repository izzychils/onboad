import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Banknote, Ticket } from 'lucide-react';
import { useSample } from '../../../context/SampleContext';
import type { Project } from '../../../types/workspace';
import { ACC, activityProfit } from '../../../lib/finance';
import { day, money, moneyShort, patch, percent, plural } from '../../../lib/format';
import { TxForm } from '../../../components/finance/TxParts';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Badge, Button, Empty, Facts, Notice, Page, Panel, Stat, Stats, UnitTag, useParam } from '../../../components/ui/kit';
import { Drawer } from '../../../components/ui/overlay';

const Activities: React.FC = () => {
  const { view, can, act, ledger, inUnit } = useSample();
  const [open, setOpen] = useParam('open');
  const [paying, setPaying] = useState(false);
  const rows = view.projects
    .filter((p) => inUnit(p.unitId))
    .map((p) => ({ project: p, r: activityProfit(p, ledger, view.accounts) }))
    .filter(({ project, r }) => project.ticketing || r.revenue || r.otherCosts);
  type Line = (typeof rows)[number];
  const customer = (p?: Project) => view.customers.find((c) => c.id === p?.customerId);
  const sum = (pick: (l: Line) => number) => rows.reduce((n, l) => n + pick(l), 0);
  const columns: Column<Line>[] = [
    { id: 'name', label: 'Activity', cell: ({ project }) => <span className="ob-cell-two">{project.name}<small>{project.ticketing ? (project.ticketing.model === 'own' ? 'Our own event' : `For ${customer(project)?.name ?? 'a host'}`) : project.kind}</small></span>, sort: ({ project }) => project.name },
    { id: 'unit', label: 'Unit', cell: ({ project }) => <UnitTag id={project.unitId} />, minor: true },
    { id: 'date', label: 'Date', cell: ({ project }) => day(project.end), sort: ({ project }) => project.end },
    { id: 'sold', label: 'Customers paid', align: 'end', cell: ({ r }) => (r.tickets ? money(r.tickets.net) : '-'), sort: ({ r }) => r.tickets?.net ?? 0, minor: true },
    { id: 'revenue', label: 'We earned', align: 'end', cell: ({ r }) => money(r.revenue), sort: ({ r }) => r.revenue },
    { id: 'costs', label: 'Our costs', align: 'end', cell: ({ r }) => money(r.otherCosts + r.fees), sort: ({ r }) => r.otherCosts + r.fees },
    { id: 'profit', label: 'Profit', align: 'end', cell: ({ r }) => <span className="ob-cell-two"><strong className={r.profit < 0 ? 'ob-loss' : ''}>{money(r.profit)}</strong><small>{r.margin === null ? 'No revenue' : `${percent(r.margin)} margin`}</small></span>, sort: ({ r }) => r.profit },
  ];
  const picked = rows.find((l) => l.project.id === open);
  const t = picked?.r.tickets;
  const platform = picked?.project.ticketing?.model === 'platform';
  const steps = picked && t ? [
    { label: 'Tickets sold', value: t.gross, note: `${plural(t.paidTickets, 'paid ticket')}${t.complimentary ? `, ${t.complimentary} free` : ''}` },
    { label: 'Refunds', value: -t.refunds },
    ...(platform ? [{ label: 'Belongs to the host', value: -t.organizerShare }] : []),
    { label: platform && picked.project.ticketing?.feeBorneBy === 'organizer' ? 'Processor fee, paid by the host' : 'Processor fee', value: -(picked.project.ticketing?.processorFee ?? 0) },
    ...picked.r.costRows.map((c) => ({ label: c.account.name, value: -c.amount })),
  ].filter((s) => s.value) : [];

  return (
    <Page title="Activity profit" lead="What each event, campaign or contract really earned. Ticket money that belongs to a host never counts as ours.">
      {rows.length === 0 ? <Empty icon={Ticket} title="No activities with money yet">Tag a transaction with an event or campaign and it shows here.</Empty> : (
        <>
          <Stats>
            <Stat label="Tickets sold for" value={moneyShort(sum(({ r }) => r.tickets?.net ?? 0))} note="Paid by the public, after refunds" />
            <Stat label="We earned" value={moneyShort(sum(({ r }) => r.revenue))} note="Commission and our own tickets" />
            <Stat label="Profit" value={moneyShort(sum(({ r }) => r.profit))} note={percent(sum(({ r }) => r.revenue) ? sum(({ r }) => r.profit) / sum(({ r }) => r.revenue) : null) + ' margin'} />
            <Stat label="Owed to hosts" value={moneyShort(sum(({ r }) => r.tickets?.payoutDue ?? 0))} note="Hold this. It is not ours" />
          </Stats>
          <DataTable label="Activities" rows={rows} columns={columns} rowId={(l) => l.project.id} onOpen={(l) => setOpen(l.project.id)} initialSort={{ id: 'date', desc: true }} />
        </>
      )}
      {picked && (
        <Drawer open onClose={() => setOpen('')} title={picked.project.name} note={picked.project.description} wide footer={platform && t && t.payoutDue > 0 && can('finance.record') && <Button tone="ink" icon={Banknote} onClick={() => setPaying(true)}>Record host payout</Button>}>
          <Stats><Stat label="We earned" value={money(picked.r.revenue)} /><Stat label="Profit" value={money(picked.r.profit)} note={picked.r.margin === null ? 'No revenue, so no margin' : `${percent(picked.r.margin)} margin`} /></Stats>
          {t && (
            <Panel title="From ticket price to profit">
              <ul className="ob-fall">
                {steps.map((s, i) => <li key={s.label}><span>{s.label}{'note' in s && s.note && <small>{s.note}</small>}</span><i><motion.b className={s.value < 0 ? 'is-out' : ''} initial={{ width: 0 }} animate={{ width: `${Math.max(1, (Math.abs(s.value) / t.gross) * 100)}%` }} transition={{ delay: i * 0.08, duration: 0.6, ease: [0.22, 1, 0.36, 1] }} /></i><span className="ob-num">{s.value < 0 ? '-' : ''}{money(Math.abs(s.value))}</span></li>)}
                <li className="is-total"><span>Our profit</span><i /><span className="ob-num">{money(picked.r.profit)}</span></li>
              </ul>
              {platform && picked.project.ticketing?.feeBorneBy === 'organizer' && <p className="ob-muted">The host pays the processor fee, so it lowers their payout and not our profit.</p>}
            </Panel>
          )}
          {picked.project.ticketing && (
            <div className="ob-sheet-scroll"><table className="ob-sheet"><thead><tr><th scope="col">Ticket</th><th scope="col">Price</th><th scope="col">Sold</th><th scope="col">Free</th><th scope="col">Refunded</th><th scope="col">Total</th></tr></thead><tbody>{picked.project.ticketing.tiers.map((tier) => <tr key={tier.name}><th scope="row">{tier.name}</th><td>{money(tier.price)}</td><td>{tier.sold}</td><td>{tier.complimentary}</td><td>{tier.refunded}</td><td>{money(tier.price * (tier.sold - tier.refunded))}</td></tr>)}</tbody></table></div>
          )}
          {!t && <Facts items={picked.r.costRows.map((c) => [c.account.name, money(c.amount)])} />}
          {platform && t && <Facts items={[['Host', customer(picked.project)?.name ?? 'Unknown'], ['Host is owed in total', money(t.organizerShare)], ['Already paid out', money(picked.project.ticketing?.payoutSettled ?? 0)], ['Still to pay out', <Badge key="p" tone={t.payoutDue ? 'warn' : 'good'}>{t.payoutDue ? money(t.payoutDue) : 'Settled'}</Badge>]]} />}
          {!picked.r.agrees && <Notice tone="warn">Tickets say {money(picked.r.revenue)} and the books say {money(picked.r.ledgerRevenue)}. Check the settlement was recorded.</Notice>}
          {picked.r.agrees && t && <Notice tone="good">The ticket record and the books agree.</Notice>}
          <TxForm
            open={paying}
            onClose={() => setPaying(false)}
            title="Record a host payout"
            preset={{ kind: 'payment', amount: t?.payoutDue ?? 0, counterparty: customer(picked.project)?.name ?? '', memo: `Host payout, ${picked.project.name}`, bankAccountId: 'a-1020', splits: [{ accountId: ACC.payout, unitId: picked.project.unitId, activityId: picked.project.id, amount: t?.payoutDue ?? 0 }] }}
            onSaved={(tx) => {
              if (tx.status === 'draft') return;
              act('Recorded a host payout', picked.project.name, (data) => {
                const event = data.projects.find((p) => p.id === picked.project.id);
                return event?.ticketing ? { ...data, projects: patch(data.projects, event.id, { ticketing: { ...event.ticketing, payoutSettled: event.ticketing.payoutSettled + tx.amount } }) } : data;
              });
            }}
          />
        </Drawer>
      )}
    </Page>
  );
};

export default Activities;
