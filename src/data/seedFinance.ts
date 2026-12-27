import type {
  Account,
  BankImport,
  BankRow,
  Budget,
  Compensation,
  Customer,
  ExpenseRequest,
  Invoice,
  PayrollRun,
  Project,
  RecurringExpense,
  TenantData,
  Transaction,
} from '../types/workspace';
import { ACC, bankBalance, invoiceTotals, payNet, signedAmount } from '../lib/finance';
import { addDays, localDate } from '../lib/format';
import { fingerprint } from '../lib/csv';

const N = (naira: number) => Math.round(naira * 100);

/** Small fixed-seed generator: the sample books are identical on every load. */
const random = (() => {
  let state = 20261227;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
})();
const around = (naira: number, wobble = 0.12) => N(Math.round((naira * (1 - wobble + random() * wobble * 2)) / 500) * 500);

/* ---------------------------------------------------------------- accounts */

type AccountSeed = [id: string, name: string, type: Account['type'], group: Account['group'], extra?: Partial<Account>];

export const ACCOUNTS: Account[] = (
  [
    ['1010', 'Operating account', 'asset', 'Bank and cash', { isBank: true, currency: 'NGN', opening: N(4200000) }],
    ['1020', 'Paystack balance', 'asset', 'Bank and cash', { isBank: true, currency: 'NGN', opening: 0 }],
    ['1030', 'Dollar account', 'asset', 'Bank and cash', { isBank: true, currency: 'USD', opening: 250000, openingRate: 1520 }],
    ['1040', 'Petty cash', 'asset', 'Bank and cash', { isBank: true, currency: 'NGN', opening: N(150000) }],
    ['1100', 'Customers owe us', 'asset', 'Balance sheet'],
    ['1500', 'Equipment', 'asset', 'Balance sheet'],
    ['2000', 'Suppliers to pay', 'liability', 'Balance sheet'],
    ['2100', 'Paid in advance by customers', 'liability', 'Balance sheet'],
    ['2200', 'School fees held for schools', 'liability', 'Held for others'],
    ['2210', 'Ticket money owed to hosts', 'liability', 'Held for others'],
    ['2300', 'Staff pay owed', 'liability', 'Balance sheet'],
    ['2310', 'Payroll deductions owed', 'liability', 'Balance sheet'],
    ['2400', 'Founder loan', 'liability', 'Capital and loans'],
    ['2500', 'VAT to pay', 'liability', 'Balance sheet'],
    ['3000', 'Opening equity', 'equity', 'Balance sheet'],
    ['3100', 'Capital put in', 'equity', 'Capital and loans'],
    ['4000', 'Subscriptions', 'revenue', 'Revenue'],
    ['4010', 'Ticket commission', 'revenue', 'Revenue'],
    ['4020', 'Service fees', 'revenue', 'Revenue'],
    ['4030', 'Own event tickets', 'revenue', 'Revenue'],
    ['4040', 'Sponsorship', 'revenue', 'Revenue'],
    ['4900', 'Refunds and credit notes', 'revenue', 'Refunds'],
    ['4100', 'Grants', 'other_income', 'Grants and other income'],
    ['4110', 'Other income', 'other_income', 'Grants and other income'],
    ['5000', 'Hosting', 'direct_cost', 'Direct costs'],
    ['5010', 'Payment processor fees', 'direct_cost', 'Direct costs'],
    ['5020', 'Event delivery', 'direct_cost', 'Direct costs'],
    ['5030', 'Project contractors', 'direct_cost', 'Direct costs'],
    ['6000', 'Staff pay', 'expense', 'Operating expenses'],
    ['6010', 'Marketing', 'expense', 'Operating expenses'],
    ['6020', 'Transport', 'expense', 'Operating expenses'],
    ['6030', 'Software', 'expense', 'Operating expenses'],
    ['6040', 'Office and utilities', 'expense', 'Operating expenses'],
    ['6050', 'Training', 'expense', 'Operating expenses'],
    ['6060', 'Professional fees', 'expense', 'Operating expenses'],
    ['6070', 'Bank charges', 'expense', 'Operating expenses'],
  ] as AccountSeed[]
).map(([code, name, type, group, extra]) => ({ id: `a-${code}`, code, name, type, group, ...extra }));

/* --------------------------------------------------------------- customers */

type SchoolSeed = [name: string, city: string, students: number, rate: number, stage: Customer['stage'], contact: string, role: string, tags: string[]];

const SCHOOLS: SchoolSeed[] = [
  ['Cedarbrook Academy', 'Ikeja, Lagos', 520, 2800, 'Active', 'Mrs Folake Adeleke', 'Bursar', ['Annual plan']],
  ['Harbour View College', 'Lekki, Lagos', 610, 2800, 'Active', 'Mr Emeka Obi', 'Principal', ['Reference customer']],
  ['Palmgrove School', 'Ibadan', 340, 3000, 'Active', 'Ms Rukayat Lawal', 'Administrator', []],
  ['Riverside Montessori', 'Port Harcourt', 180, 3400, 'Active', 'Mrs Ngozi Eze', 'Proprietor', ['Small school']],
  ['Crestline International', 'Abuja', 450, 3200, 'At risk', 'Mr Danladi Musa', 'Head of ICT', ['Needs attention']],
  ['Sunbeam Primary', 'Abeokuta', 240, 2800, 'Active', 'Mrs Kemi Ojo', 'Head teacher', []],
  ['Oakhaven College', 'Enugu', 390, 2800, 'Active', 'Mr Obinna Agu', 'Vice principal', []],
  ['Lakeside Grammar', 'Kaduna', 420, 2800, 'Active', 'Mr Yusuf Garba', 'Bursar', []],
  ['Brightwater School', 'Benin City', 280, 3000, 'Active', 'Mrs Osas Igbinedion', 'Administrator', []],
  ['Maple Court School', 'Akure', 210, 2800, 'Churned', 'Mr Dele Ajayi', 'Owner', []],
];

const contact = (id: string, name: string, role: string) => ({
  id: `${id}-c1`, name, role, email: `${name.split(' ').slice(-1)[0].toLowerCase()}@customer.example`, phone: '+234 800 000 0200',
});

const CUSTOMERS: Customer[] = [
  ...SCHOOLS.map(([name, location, quantity, , stage, person, role, tags], i): Customer => ({
    id: `cu${i + 1}`, name, legalName: `${name} Ltd`, type: 'Business', unitId: 'sp', stage, location,
    contacts: i === 1 ? [contact(`cu${i + 1}`, person, role), { id: 'cu2-c2', name: 'Mrs Bisi Cole', role: 'Accounts', email: 'cole@customer.example', phone: '+234 800 000 0201' }] : [contact(`cu${i + 1}`, person, role)],
    ownerId: i % 3 === 0 ? 'u3' : 'u10', source: i % 2 ? 'Referral' : 'School fair', priority: stage === 'At risk' ? 'Urgent' : i < 3 ? 'High' : 'Normal',
    tags, plan: 'SchoolPaddi per student', quantity, billingPeriod: 'Per term',
    renewalDate: stage === 'Churned' ? '2026-08-31' : i % 4 === 1 ? '2027-01-18' : '2027-01-31',
    lastContact: addDays('2026-12-22', -i * 3), nextFollowUp: addDays('2026-12-27', stage === 'At risk' ? 2 : i * 2 + 1), consent: true,
    lossReason: stage === 'Churned' ? 'Moved to a free tool after fees went up' : undefined,
    notes: stage === 'At risk' ? [{ id: 'cn1', by: 'u10', at: '2026-12-22T17:40:00Z', body: 'New head of ICT prefers another tool. Principal is still on our side. Call booked for Tuesday.' }] : [],
  })),
  ...([
    ['cu11', 'Swiftline Haulage', 'Apapa, Lagos', 'cs', 'Active', 'Monthly support retainer', 'Mr Femi Dada', 'Operations director', 'Monthly', '2027-01-14'],
    ['cu12', 'Adunni Kitchens', 'Surulere, Lagos', 'cs', 'Active', 'Website and ordering retainer', 'Ms Adunni Balogun', 'Founder', 'Monthly', '2027-02-28'],
    ['cu13', 'Terrace Properties', 'Abuja', 'cs', 'Active', 'Tenant portal build', 'Mr Ibrahim Yaro', 'Managing partner', 'One-off', '2027-03-31'],
    ['cu14', 'Pulse Night Events', 'Victoria Island, Lagos', 'iv', 'Active', 'Host, 5% commission', 'Ms Tomi Bakare', 'Producer', 'Per event', '2027-04-30'],
    ['cu15', 'TechNest Community', 'Yaba, Lagos', 'iv', 'Active', 'Host, 5% commission', 'Mr Ken Udo', 'Organiser', 'Per event', '2027-06-30'],
    ['cu16', 'Greenfield Food Fair', 'Ibadan', 'iv', 'Active', 'Host, 5% commission', 'Mrs Sade Oni', 'Director', 'Per event', '2027-05-31'],
    ['cu17', 'Willowbank School', 'Ajah, Lagos', 'sp', 'Demo', 'Quote sent for 380 students', 'Mrs Amina Bala', 'Principal', 'Per term', '2027-01-31'],
    ['cu18', 'Northgate Academy', 'Jos', 'sp', 'Contacted', 'Interested in report cards', 'Mr Pam Dung', 'Administrator', 'Per term', '2027-01-31'],
    ['cu19', 'Hillcrest Early Years', 'Lagos', 'sp', 'Lead', 'Came through the website', 'Ms Joy Etim', 'Owner', 'Per term', '2027-01-31'],
    ['cu20', 'Lagoon Jazz Series', 'Ikoyi, Lagos', 'iv', 'Trial', 'First event in February', 'Mr Wale Ige', 'Curator', 'Per event', '2027-02-28'],
  ] as Array<[string, string, string, string, Customer['stage'], string, string, string, Customer['billingPeriod'], string]>).map(
    ([id, name, location, unitId, stage, plan, person, role, billingPeriod, renewalDate], i): Customer => ({
      id, name, legalName: `${name} Ltd`, type: 'Business', unitId, stage, location, contacts: [contact(id, person, role)],
      ownerId: unitId === 'sp' ? 'u3' : 'u5', source: i % 2 ? 'Website' : 'Referral', priority: i === 6 ? 'High' : 'Normal', tags: [],
      plan, quantity: id === 'cu17' ? 380 : 1, billingPeriod, renewalDate, lastContact: addDays('2026-12-21', -i * 2), nextFollowUp: addDays('2026-12-28', i), consent: i !== 8, notes: [],
    })
  ),
];

/* ---------------------------------------------------------------- invoices */

const TERMS = [
  { start: '2026-01-12', end: '2026-04-30', issue: '2026-01-12', due: '2026-02-02' },
  { start: '2026-05-04', end: '2026-08-31', issue: '2026-05-04', due: '2026-05-25' },
  { start: '2026-09-07', end: '2026-12-31', issue: '2026-09-07', due: '2026-10-05' },
];

const invoices: Invoice[] = [];
const transactions: Transaction[] = [];
let txCount = 0;
let receiptCount = 0;

const stamp = (date: string, hour = 10, minute = 0) =>
  `${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`;

const tx = (
  input: Pick<Transaction, 'kind' | 'amount' | 'counterparty' | 'memo' | 'splits'> & Partial<Transaction> & { date: string }
): Transaction => {
  txCount += 1;
  const { date, ...rest } = input;
  const ref = `TX-${String(txCount).padStart(4, '0')}`;
  const live = !rest.status || rest.status === 'posted' || rest.status === 'reversed';
  if (rest.kind === 'receipt' && rest.customerId && live) receiptCount += 1;
  const row: Transaction = {
    id: `tx${txCount}`, ref, status: 'posted', occurredAt: stamp(date, 8 + (txCount % 9), (txCount * 7) % 60), postingDate: date,
    currency: 'NGN', fxRate: 1, bankAccountId: 'a-1010', channel: 'Bank transfer', externalRef: `FT${date.slice(2).replace(/-/g, '')}${String(txCount).padStart(4, '0')}`,
    allocations: [], evidence: live ? [`${ref} proof.pdf`] : [], createdBy: 'u7', approvedBy: live ? 'u8' : undefined,
    receiptNo: rest.kind === 'receipt' && rest.customerId && live ? `RCT-${String(receiptCount).padStart(4, '0')}` : undefined,
    history: live
      ? [
          { at: stamp(date, 11), by: 'u7', text: 'Recorded and submitted' },
          { at: stamp(date, 14), by: 'u8', text: 'Approved' },
          { at: stamp(date, 15), by: 'u7', text: 'Posted to the ledger' },
        ]
      : [{ at: stamp(date, 11), by: 'u7', text: 'Recorded' }],
    ...rest,
  };
  transactions.push(row);
  return row;
};

const issue = (input: Pick<Invoice, 'unitId' | 'customerId' | 'issueDate' | 'dueDate' | 'lines'> & Partial<Invoice>): Invoice => {
  const unit = input.unitId.toUpperCase();
  const count = invoices.filter((i) => i.unitId === input.unitId).length + 1;
  const invoice: Invoice = {
    id: `inv${invoices.length + 1}`, number: `${unit}-2026-${String(count).padStart(3, '0')}`, status: 'issued', currency: 'NGN', fxRate: 1,
    recognition: 'immediate', notes: '', creditNotes: [], createdBy: 'u7', approvedBy: 'u8',
    history: [{ at: stamp(input.issueDate, 9), by: 'u7', text: 'Issued to the customer' }],
    ...input,
  };
  invoices.push(invoice);
  return invoice;
};

/** Record a customer payment. Paystack takes 1.5% before it reaches us. */
const collect = (invoice: Invoice, date: string, share: number, viaPaystack = false) => {
  const customer = CUSTOMERS.find((c) => c.id === invoice.customerId);
  const amount = Math.round((invoiceTotals(invoice).total * share) / 100) * 100;
  const fee = viaPaystack ? Math.round(amount * 0.015) : 0;
  tx({
    kind: 'receipt', date, amount: amount - fee, customerId: invoice.customerId, counterparty: customer?.name ?? '', memo: `Payment for ${invoice.number}`,
    allocations: [{ invoiceId: invoice.id, amount }],
    splits: fee ? [{ accountId: ACC.fees, unitId: invoice.unitId, amount: -fee, note: 'Processor fee' }] : [],
    ...(viaPaystack ? { bankAccountId: 'a-1020', channel: 'Paystack' as const, externalRef: `PSK-${date.replace(/-/g, '')}-${invoice.id}` } : {}),
  });
};

TERMS.forEach((term, t) => {
  SCHOOLS.forEach(([, , students, rate, stage], i) => {
    if (stage === 'Churned' && t === 2) return;
    const invoice = issue({
      unitId: 'sp', customerId: `cu${i + 1}`, issueDate: term.issue, dueDate: term.due, recognition: 'term', termStart: term.start, termEnd: term.end,
      lines: [{ description: 'SchoolPaddi subscription, per student per term', qty: students, unitPrice: N(rate), discountPct: i === 0 ? 5 : 0, taxPct: 0, accountId: 'a-4000' }],
    });
    const paystack = i % 3 === 2;
    if (t < 2) {
      if (i % 4 === 3) {
        collect(invoice, addDays(term.issue, 12), 0.5);
        collect(invoice, addDays(term.issue, 40), 0.5);
      } else collect(invoice, addDays(term.issue, 6 + i * 2), 1, paystack);
      return;
    }
    // This term: one school is part paid twice, one part paid once, one owes it all.
    if (i === 6) {
      collect(invoice, '2026-10-02', 0.4);
      collect(invoice, '2026-11-13', 0.3);
    } else if (i === 7) collect(invoice, '2026-10-16', 0.5);
    else if (i !== 4) collect(invoice, addDays(term.issue, 10 + i * 4), 1, paystack);
  });
});

for (let month = 1; month <= 12; month += 1) {
  const period = `2026-${String(month).padStart(2, '0')}`;
  for (const [customerId, amount, label] of [
    ['cu11', 450000, 'Support retainer'],
    ['cu12', 320000, 'Website and ordering retainer'],
  ] as const) {
    if (customerId === 'cu12' && month < 3) continue;
    const invoice = issue({
      unitId: 'cs', customerId, issueDate: `${period}-01`, dueDate: `${period}-15`,
      lines: [{ description: label, qty: 1, unitPrice: N(amount), discountPct: 0, taxPct: 7.5, accountId: 'a-4020' }],
    });
    if (month < 12) collect(invoice, `${period}-${customerId === 'cu11' ? '12' : '18'}`, 1);
    else if (customerId === 'cu11') collect(invoice, '2026-12-14', 1);
  }
}

[
  { date: '2026-06-10', amount: 1400000, label: 'Tenant portal, discovery and design', paid: '2026-06-24' },
  { date: '2026-09-15', amount: 1800000, label: 'Tenant portal, first build', paid: '2026-10-05' },
  { date: '2026-12-10', amount: 1600000, label: 'Tenant portal, launch milestone', paid: '' },
].forEach((step) => {
  const invoice = issue({
    unitId: 'cs', customerId: 'cu13', issueDate: step.date, dueDate: addDays(step.date, 21),
    lines: [{ description: step.label, qty: 1, unitPrice: N(step.amount), discountPct: 0, taxPct: 7.5, accountId: 'a-4020' }],
  });
  if (step.paid) collect(invoice, step.paid, 1);
});

issue({
  unitId: 'sp', customerId: 'cu17', issueDate: '2026-12-23', dueDate: '2027-01-20', status: 'draft', approvedBy: undefined, recognition: 'term', termStart: '2027-01-11', termEnd: '2027-04-30',
  lines: [{ description: 'SchoolPaddi subscription, per student per term', qty: 380, unitPrice: N(2800), discountPct: 0, taxPct: 0, accountId: 'a-4000' }],
  notes: 'This price is held until 20 January 2027.', history: [{ at: stamp('2026-12-23'), by: 'u7', text: 'Draft created' }],
});

/* ------------------------------------------------------------------ events */

type EventSeed = [id: string, name: string, host: string, date: string, tiers: Array<[string, number, number, number, number]>, model: 'platform' | 'own', paidOut: boolean];

const EVENT_SEEDS: EventSeed[] = [
  ['p-e1', 'Mainland Food Fair', 'cu16', '2026-03-21', [['General', 3000, 420, 20, 8], ['Family', 9000, 60, 0, 1]], 'platform', true],
  ['p-e2', 'Builders Meetup', 'cu15', '2026-05-16', [['Standard', 5000, 260, 30, 4]], 'platform', true],
  ['p-e3', 'Rooftop Sessions', 'cu14', '2026-08-08', [['General', 7500, 380, 15, 6], ['Table', 60000, 18, 0, 0]], 'platform', true],
  ['p-e4', 'Harvest Night', 'cu14', '2026-10-24', [['General', 8000, 460, 25, 5], ['VIP', 25000, 70, 4, 1]], 'platform', true],
  // The two worked examples from the requirements, 100 tickets at 5,000 each.
  ['p-e5', 'Community Demo Day', 'cu15', '2026-11-28', [['Standard', 5000, 100, 0, 0]], 'platform', false],
  ['p-e6', 'Iventverse Host Summit', '', '2026-12-05', [['Standard', 5000, 100, 12, 0]], 'own', true],
];

const EVENTS: Project[] = EVENT_SEEDS.map(([id, name, customerId, date, tiers, model, paidOut]) => {
  const net = tiers.reduce((sum, [, price, sold, , refunded]) => sum + N(price) * (sold - refunded), 0);
  const commission = model === 'platform' ? Math.round(net * 0.05) : 0;
  const processorFee = Math.round(net * 0.02);
  const share = net - commission - processorFee;
  const settledOn = addDays(date, 3);
  const settlementRef = `STL-${date.replace(/-/g, '')}`;
  tx({
    kind: 'receipt', date: settledOn, amount: net - processorFee, bankAccountId: 'a-1020', channel: 'Paystack', counterparty: customerId ? (CUSTOMERS.find((c) => c.id === customerId)?.name ?? '') : 'Ticket buyers',
    externalRef: settlementRef, memo: `Ticket settlement, ${name}`,
    splits:
      model === 'platform'
        ? [
            { accountId: ACC.commission, unitId: 'iv', amount: commission, activityId: id, note: 'Our commission' },
            { accountId: ACC.payout, unitId: 'iv', amount: share, activityId: id, note: 'Owed to the host' },
          ]
        : [
            { accountId: ACC.tickets, unitId: 'iv', amount: net, activityId: id, note: 'Ticket sales' },
            { accountId: ACC.fees, unitId: 'iv', amount: -processorFee, activityId: id, note: 'Processor fee' },
          ],
  });
  if (model === 'platform' && paidOut) {
    tx({
      kind: 'payment', date: addDays(date, 6), amount: share, bankAccountId: 'a-1020', counterparty: CUSTOMERS.find((c) => c.id === customerId)?.name ?? '', memo: `Host payout, ${name}`,
      splits: [{ accountId: ACC.payout, unitId: 'iv', amount: share, activityId: id }],
    });
  }
  if (model === 'own') {
    ([['Hall and sound', 180000], ['Food and drinks', 120000]] as const).forEach(([label, cost]) =>
      tx({ kind: 'payment', date: addDays(date, -4), amount: N(cost), counterparty: label === 'Hall and sound' ? 'Terrace Hall' : 'Adunni Kitchens', memo: `${label}, ${name}`, splits: [{ accountId: 'a-5020', unitId: 'iv', amount: N(cost), activityId: id }] })
    );
  }
  return {
    id, name, kind: 'Event', unitId: 'iv', customerId: customerId || undefined, ownerId: 'u5', memberIds: ['u5', 'u12', 'u2'], start: date, end: date, status: 'Done',
    description: model === 'platform' ? 'Tickets sold for an outside host. We keep the commission.' : 'Our own event. Ticket sales are ours.', budget: model === 'own' ? N(350000) : 0,
    ticketing: {
      model, tiers: tiers.map(([tier, price, sold, complimentary, refunded]) => ({ name: tier, price: N(price), sold, complimentary, refunded, voided: 0 })),
      discounts: 0, commission, processorFee, feeBorneBy: 'organizer', payoutSettled: paidOut && model === 'platform' ? share : 0, settlementRef,
    },
  };
});

/* ---------------------------------------------------- everyday money in, out */

const pay = (date: string, amount: number, accountId: string, unitId: string, counterparty: string, memo: string, extra: Partial<Transaction> = {}) =>
  tx({ kind: 'payment', date, amount, counterparty, memo, splits: [{ accountId, unitId, amount }], ...extra });

for (let month = 1; month <= 12; month += 1) {
  const p = `2026-${String(month).padStart(2, '0')}`;
  pay(`${p}-03`, around(185000, 0.05), 'a-5000', 'sp', 'Cloudbase Hosting', 'SchoolPaddi servers');
  pay(`${p}-03`, around(95000, 0.05), 'a-5000', 'iv', 'Cloudbase Hosting', 'Iventverse servers');
  pay(`${p}-08`, around(140000, 0.35), 'a-6010', 'sp', 'Brightside Media', 'School campaigns');
  pay(`${p}-09`, around(110000, 0.35), 'a-6010', 'iv', 'Brightside Media', 'Host campaigns');
  pay(`${p}-05`, around(165000, 0.08), 'a-6040', 'sh', 'Yaba Workspace', 'Office rent and power');
  pay(`${p}-11`, around(38000, 0.3), 'a-6020', 'sp', 'Staff transport', 'School visits', { bankAccountId: month % 3 === 0 ? 'a-1040' : 'a-1010', channel: month % 3 === 0 ? 'Cash' : 'Bank transfer' });
  if (month % 2 === 0) pay(`${p}-13`, around(120000, 0.2), 'a-5030', 'cs', 'Freelance design', 'Client design support');
  if (month % 3 === 1) pay(`${p}-19`, around(90000, 0.2), 'a-6050', 'sh', 'Skillhouse', 'Team training');
  if (month % 3 === 0) pay(`${p}-20`, around(210000, 0.05), 'a-6060', 'sh', 'Eze and Partners', 'Quarterly accounting review');
  if (month < 12) {
    tx({
      kind: 'payment', date: `${p}-02`, amount: 9500, currency: 'USD', fxRate: 1480 + month * 6, fxSource: 'Bank rate on the day', bankAccountId: 'a-1030', channel: 'Card', counterparty: 'Toolstack', memo: 'Design and code tools',
      splits: [{ accountId: 'a-6030', unitId: 'sh', amount: 9500 }],
    });
  }
}

tx({ kind: 'receipt', date: '2026-02-10', amount: N(1500000), counterparty: 'Founder', memo: 'Founder loan', splits: [{ accountId: 'a-2400', unitId: 'sh', amount: N(1500000) }] });
tx({ kind: 'receipt', date: '2026-04-14', amount: N(1000000), counterparty: 'Founder', memo: 'Capital put in', splits: [{ accountId: 'a-3100', unitId: 'sh', amount: N(1000000) }] });
tx({ kind: 'receipt', date: '2026-07-21', amount: N(750000), counterparty: 'Digital Skills Fund', memo: 'Education technology grant', splits: [{ accountId: 'a-4100', unitId: 'sp', amount: N(750000) }] });
tx({ kind: 'receipt', date: '2026-11-17', amount: N(640000), counterparty: 'Sunbeam Primary', memo: 'School fees collected for the school', splits: [{ accountId: ACC.held, unitId: 'sp', amount: N(640000) }] });
tx({ kind: 'payment', date: '2026-11-24', amount: N(400000), counterparty: 'Sunbeam Primary', memo: 'School fees passed on', splits: [{ accountId: ACC.held, unitId: 'sp', amount: N(400000) }] });
tx({ kind: 'payment', date: '2026-09-04', amount: N(680000), counterparty: 'Mainland Computers', memo: 'Two laptops', splits: [{ accountId: 'a-1500', unitId: 'sh', amount: N(680000) }] });
tx({ kind: 'transfer', date: '2026-11-09', amount: N(1900000), bankAccountId: 'a-1020', toAccountId: 'a-1010', counterparty: 'Own accounts', memo: 'Move Paystack balance to operating', splits: [] });
tx({ kind: 'transfer', date: '2026-03-10', amount: N(2000000), bankAccountId: 'a-1020', toAccountId: 'a-1010', counterparty: 'Own accounts', memo: 'Move Paystack balance to operating', splits: [] });
tx({ kind: 'transfer', date: '2026-06-22', amount: N(2200000), bankAccountId: 'a-1020', toAccountId: 'a-1010', counterparty: 'Own accounts', memo: 'Move Paystack balance to operating', splits: [] });
tx({ kind: 'transfer', date: '2026-06-15', amount: N(100000), toAccountId: 'a-1040', counterparty: 'Own accounts', memo: 'Top up petty cash', splits: [] });

// A mistake, and its correction. Posted entries are reversed, never edited.
const wrong = pay('2026-12-08', N(110000), 'a-6010', 'sp', 'Brightside Media', 'School campaigns, entered twice', { status: 'reversed' });
const undo = tx({ kind: 'reversal', date: '2026-12-09', amount: N(110000), counterparty: 'Brightside Media', memo: `Reversal of ${wrong.ref}`, splits: [], reversalOf: wrong.id, reason: 'Entered twice', evidence: [] });
wrong.reversedBy = undo.id;
wrong.reason = 'Entered twice';

// The approval queue.
const queued = (row: Transaction, text: string) => {
  row.approvedBy = undefined;
  row.history = [{ at: stamp(row.postingDate, 11), by: row.createdBy, text }];
  return row;
};
queued(pay('2026-12-23', N(780000), 'a-5000', 'sp', 'Cloudbase Hosting', 'Yearly server renewal', { status: 'submitted', evidence: ['Cloudbase renewal quote.pdf'] }), 'Recorded and submitted');
queued(pay('2026-12-22', N(96000), 'a-6020', 'iv', 'Staff transport', 'Summit logistics', { status: 'submitted' }), 'Recorded and submitted');
queued(
  tx({ kind: 'receipt', date: '2026-12-24', amount: N(250000), customerId: 'cu20', counterparty: 'Lagoon Jazz Series', memo: 'Setup fee for February event', status: 'submitted', splits: [{ accountId: 'a-4020', unitId: 'iv', amount: N(250000) }] }),
  'Recorded and submitted'
);
const ready = pay('2026-12-21', N(145000), 'a-6010', 'sp', 'Brightside Media', 'Resumption campaign deposit', { status: 'approved' });
ready.approvedBy = 'u8';
queued(
  tx({ kind: 'payment', date: '2026-12-24', amount: 12000, currency: 'USD', fxRate: null, bankAccountId: 'a-1030', channel: 'Card', counterparty: 'Toolstack', memo: 'Design and code tools, December', status: 'draft', splits: [{ accountId: 'a-6030', unitId: 'sh', amount: 12000 }] }),
  'Draft saved'
);

/* ----------------------------------------------------------------- payroll */

const PAY: Array<[memberId: string, unitId: string, naira: number, start: number, type?: Compensation['workType']]> = [
  ['u6', 'sh', 380000, 1], ['u13', 'sh', 230000, 1], ['u7', 'sh', 260000, 1], ['u8', 'sh', 180000, 1, 'Contractor'], ['u4', 'sh', 240000, 1],
  ['u10', 'sp', 300000, 1], ['u5', 'iv', 340000, 1], ['u12', 'cs', 290000, 1], ['u9', 'sp', 170000, 1], ['u2', 'sp', 180000, 11], ['u1', 'sp', 220000, 12], ['u3', 'sp', 150000, 12],
];

const COMPENSATION: Compensation[] = PAY.map(([memberId, unitId, naira, start, workType]) => ({
  id: `comp-${memberId}`, memberId, unitId, workType: workType ?? 'Employee', rate: N(naira), currency: 'NGN', frequency: 'Monthly',
  effectiveFrom: `2026-${String(start).padStart(2, '0')}-01`, active: true, history: [{ at: stamp(`2026-${String(start).padStart(2, '0')}-01`), by: 'u4', text: 'Pay agreed and recorded' }],
}));

const PAYROLL: PayrollRun[] = Array.from({ length: 12 }, (_, i) => {
  const month = i + 1;
  const period = `2026-${String(month).padStart(2, '0')}`;
  const pending = month === 12;
  const run: PayrollRun = {
    id: `pr-${period}`, period, status: pending ? 'submitted' : 'approved', preparedBy: 'u4',
    lines: PAY.filter(([, , , start]) => start <= month).map(([memberId, unitId, naira]) => {
      const line = {
        id: `${period}-${memberId}`, memberId, unitId, base: N(naira), allowance: N(Math.round(naira * 0.05)), bonus: month === 12 ? N(Math.round(naira * 0.1)) : 0,
        reimbursement: memberId === 'u9' && month % 4 === 0 ? N(12000) : 0, deductions: N(Math.round(naira * 0.08)), approvedBy: pending ? undefined : 'u8', payments: [] as PayrollRun['lines'][number]['payments'],
      };
      if (!pending) {
        const net = payNet(line);
        const short = month === 11 && memberId === 'u8';
        line.payments.push({
          id: `pp-${line.id}`, amount: short ? Math.round((net * 0.6) / 100) * 100 : net, paidAt: stamp(`${period}-27`, 9), channel: 'Bank transfer',
          reference: `SAL${period.replace('-', '')}`, accountId: 'a-1010', recordedBy: 'u7',
        });
      }
      return line;
    }),
    history: [{ at: stamp(`${period}-23`), by: 'u4', text: 'Prepared and submitted' }, ...(pending ? [] : [{ at: stamp(`${period}-25`), by: 'u8', text: 'Approved' }])],
  };
  return run;
});

/* ----------------------------------------------------------------- budgets */

const budget = (id: string, name: string, unitId: string, ownerId: string, lines: Array<[string, number, number?]>, status: Budget['status'] = 'approved', quarter = '2026-Q4'): Budget => ({
  id, name, unitId, quarter, ownerId, fundingSource: 'Operating income', status, version: 1,
  lines: lines.map(([accountId, naira, reforecast]) => ({ accountId, approved: N(naira), reforecast: reforecast ? N(reforecast) : undefined })),
  history: [{ at: '2026-09-25T10:00:00Z', by: 'u6', text: status === 'approved' ? 'Baseline approved' : 'Draft started' }],
});

const BUDGETS: Budget[] = [
  budget('b-sp', 'SchoolPaddi, fourth quarter', 'sp', 'u10', [['a-6000', 2600000], ['a-5000', 1400000], ['a-6010', 520000, 640000], ['a-6020', 130000], ['a-5010', 60000]]),
  budget('b-iv', 'Iventverse, fourth quarter', 'iv', 'u5', [['a-6000', 1100000], ['a-5000', 300000], ['a-6010', 360000], ['a-5020', 350000], ['a-6020', 120000]]),
  budget('b-cs', 'Client services, fourth quarter', 'cs', 'u5', [['a-6000', 950000], ['a-5030', 300000]]),
  budget('b-sh', 'Shared services, fourth quarter', 'sh', 'u13', [['a-6000', 4300000], ['a-6040', 520000], ['a-6030', 520000], ['a-6050', 100000], ['a-6060', 220000]]),
];

const REQUESTS: ExpenseRequest[] = [
  { id: 'er1', title: 'Projector for school demos', unitId: 'sp', accountId: 'a-6010', amount: N(185000), vendor: 'Mainland Computers', neededBy: '2026-12-30', requestedBy: 'u3', status: 'requested', reason: 'Two demos a week, and schools rarely have one that works.' },
  { id: 'er2', title: 'Photographer for the host summit', unitId: 'iv', accountId: 'a-5020', amount: N(60000), vendor: 'Lens and Light', neededBy: '2026-12-29', requestedBy: 'u2', status: 'approved', reason: 'Photos for the next host campaign.', decidedBy: 'u6' },
  { id: 'er3', title: 'Security course for engineers', unitId: 'sh', accountId: 'a-6050', amount: N(140000), vendor: 'Skillhouse', neededBy: '2027-01-12', requestedBy: 'u12', status: 'requested', reason: 'Needed before the first external customers.' },
  { id: 'er4', title: 'Second office generator', unitId: 'sh', accountId: 'a-6040', amount: N(950000), vendor: 'Yaba Workspace', neededBy: '2026-11-20', requestedBy: 'u13', status: 'rejected', reason: 'Backup during outages.', decidedBy: 'u6' },
];

const RECURRING: RecurringExpense[] = [
  { id: 'rc1', vendor: 'Cloudbase Hosting', amount: N(280000), currency: 'NGN', cadence: 'Monthly', nextDue: '2027-01-03', cancelBy: '2026-12-31', unitId: 'sp', accountId: 'a-5000' },
  { id: 'rc2', vendor: 'Toolstack', amount: 9500, currency: 'USD', cadence: 'Monthly', nextDue: '2027-01-02', cancelBy: '2026-12-30', unitId: 'sh', accountId: 'a-6030' },
  { id: 'rc3', vendor: 'Yaba Workspace', amount: N(165000), currency: 'NGN', cadence: 'Monthly', nextDue: '2027-01-05', cancelBy: '2027-02-05', unitId: 'sh', accountId: 'a-6040' },
  { id: 'rc4', vendor: 'Domain names', amount: N(48000), currency: 'NGN', cadence: 'Yearly', nextDue: '2027-03-19', cancelBy: '2027-03-01', unitId: 'sh', accountId: 'a-6030' },
];

/* ----------------------------------------------------------- bank statement */

/**
 * Build the fourth-quarter statements from the books, leave a few lines
 * unmatched and add some the books do not know about, the way a real month ends.
 */
const buildBank = (data: Pick<TenantData, 'accounts' | 'transactions' | 'payrollRuns'>) => {
  const imports: BankImport[] = [];
  const rows: BankRow[] = [];
  const full = data as TenantData;

  (['a-1010', 'a-1020'] as const).forEach((accountId) => {
    const importId = `imp-${accountId}`;
    const mine: BankRow[] = [];
    const push = (row: Omit<BankRow, 'id' | 'importId' | 'accountId' | 'fingerprint'>) =>
      mine.push({ ...row, id: `${importId}-${mine.length + 1}`, importId, accountId, fingerprint: fingerprint(accountId, row.date, row.amount, row.reference, row.narration) });

    const live = data.transactions.filter(
      (t) => (t.status === 'posted' || t.status === 'reconciled') && t.kind !== 'reversal' && t.postingDate >= '2026-10-01' && t.postingDate <= '2026-12-23' && (t.bankAccountId === accountId || t.toAccountId === accountId)
    );
    const open = new Set(accountId === 'a-1010' ? live.slice(-4).map((t) => t.id) : []);
    live.forEach((t) => {
      const matched = !open.has(t.id);
      push({
        date: localDate(t.occurredAt), narration: `${t.kind === 'receipt' ? 'TRF FROM' : 'TRF TO'} ${t.counterparty.toUpperCase()}`, amount: signedAmount(t, accountId), reference: t.externalRef,
        status: matched ? 'matched' : 'unmatched', txIds: matched ? [t.id] : [],
      });
      if (matched) t.status = 'reconciled';
    });
    if (accountId === 'a-1010') {
      data.payrollRuns.filter((r) => r.status === 'approved' && r.period >= '2026-10').forEach((run) => {
        const paid = run.lines.flatMap((l) => l.payments).reduce((sum, p) => sum + p.amount, 0);
        push({ date: `${run.period}-27`, narration: `BULK SALARY ${run.period}`, amount: -paid, reference: `SAL${run.period.replace('-', '')}`, status: 'matched', txIds: [], payrollRunId: run.id });
      });
      push({ date: '2026-12-22', narration: 'ACCOUNT MAINTENANCE FEE', amount: -N(3250), reference: '', status: 'unmatched', txIds: [] });
      push({ date: '2026-12-23', narration: 'TRF FROM CRESTLINE INTERNATIONAL PART PAYMENT', amount: N(300000), reference: 'FT2612239981', status: 'unmatched', txIds: [] });
      push({ date: '2026-12-18', narration: 'SMS ALERT CHARGES', amount: -N(1040), reference: '', status: 'unmatched', txIds: [] });
      push({ date: '2026-11-30', narration: 'TRF TO SELF, RETURNED SAME DAY', amount: -N(20000), reference: 'FT2611300077', status: 'excluded', txIds: [], reason: 'Returned the same day' });
      push({ date: '2026-11-30', narration: 'RTN TRF TO SELF', amount: N(20000), reference: 'FT2611300078', status: 'excluded', txIds: [], reason: 'Returned the same day' });
    }
    mine.sort((a, b) => a.date.localeCompare(b.date));
    const opening = bankBalance(full, accountId, '2026-09-30');
    imports.push({
      id: importId, fileName: accountId === 'a-1010' ? 'operating-statement-q4.csv' : 'paystack-settlements-q4.csv', accountId, source: accountId === 'a-1010' ? 'Bank CSV' : 'Paystack export',
      importedAt: '2026-12-23T15:10:00Z', by: 'u7', openingBalance: opening, closingBalance: opening + mine.reduce((sum, r) => sum + r.amount, 0), added: mine.length, duplicates: 0, rejected: 0,
    });
    rows.push(...mine);
  });
  return { imports, rows };
};

transactions.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
const bank = buildBank({ accounts: ACCOUNTS, transactions, payrollRuns: PAYROLL });

export const FINANCE = {
  accounts: ACCOUNTS,
  customers: CUSTOMERS,
  invoices,
  transactions,
  events: EVENTS,
  compensation: COMPENSATION,
  payrollRuns: PAYROLL,
  budgets: BUDGETS,
  expenseRequests: REQUESTS,
  recurring: RECURRING,
  bankImports: bank.imports,
  bankRows: bank.rows,
};
