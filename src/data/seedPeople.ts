import type {
  Announcement,
  Conversation,
  Member,
  Message,
  OnboardingPlan,
  OnboardingTask,
  Organization,
  Resource,
  Team,
  Unit,
} from '../types/workspace';
import { addDays } from '../lib/format';

/* Sample data for the pilot workspace. Every person, customer and figure here
   is made up. */

const N = (naira: number) => Math.round(naira * 100);

export const ORG: Organization = {
  id: 'mecurixtech',
  name: 'MecurixTech',
  legalName: 'MecurixTech Limited',
  baseCurrency: 'NGN',
  timezone: 'Africa/Lagos',
  approvalThreshold: N(250000),
  openingDate: '2026-01-01',
  closedQuarters: ['2026-Q1', '2026-Q2', '2026-Q3'],
  allocation: [
    { unitId: 'sp', pct: 50 },
    { unitId: 'iv', pct: 20 },
    { unitId: 'cs', pct: 30 },
  ],
  allocationBasis: 'Share of headcount, reviewed every quarter',
  sharedUnitId: 'sh',
  showContacts: true,
  integrations: [
    { id: 'csv', name: 'Bank CSV import', description: 'Upload a statement and match it to the ledger.', status: 'active' },
    { id: 'manual', name: 'Manual payment recording', description: 'Record money already received or paid outside Onboad.', status: 'active' },
    { id: 'paystack-export', name: 'Paystack export', description: 'Import a settlement export as a CSV. Read only.', status: 'active' },
    { id: 'schoolpaddi', name: 'SchoolPaddi sync', description: 'Read customers, invoices and payments from SchoolPaddi.', status: 'planned' },
    { id: 'iventverse', name: 'Iventverse sync', description: 'Read events, ticket tiers and settlements from Iventverse.', status: 'planned' },
    { id: 'checkout', name: 'Paystack checkout', description: 'Collect payments from an invoice. Off during the record-only pilot.', status: 'disabled' },
    { id: 'bankfeed', name: 'Direct bank feed', description: 'Needs your consent and an approved provider.', status: 'planned' },
  ],
};

export const UNITS: Unit[] = [
  {
    id: 'sp', name: 'SchoolPaddi', kind: 'Product', legalEntity: 'MecurixTech Limited', leadId: 'u10', slot: 1, invoicePrefix: 'SP',
    brand: { tradingName: 'SchoolPaddi', registeredName: 'MecurixTech Limited', address: '12 Sample Close, Yaba, Lagos', email: 'billing@schoolpaddi.example', phone: '+234 800 000 0001', payTo: 'Operating account, 0000000001', taxId: 'TIN 00000000-0001', footer: 'Thank you for running your school on SchoolPaddi.' },
  },
  {
    id: 'iv', name: 'Iventverse', kind: 'Product', legalEntity: 'MecurixTech Limited', leadId: 'u5', slot: 2, invoicePrefix: 'IV',
    brand: { tradingName: 'Iventverse', registeredName: 'MecurixTech Limited', address: '12 Sample Close, Yaba, Lagos', email: 'hosts@iventverse.example', phone: '+234 800 000 0002', payTo: 'Operating account, 0000000001', taxId: 'TIN 00000000-0001', footer: 'Payouts follow within 3 working days of settlement.' },
  },
  {
    id: 'cs', name: 'Client services', kind: 'Department', legalEntity: 'MecurixTech Limited', leadId: 'u12', slot: 3, invoicePrefix: 'CS',
    brand: { tradingName: 'MecurixTech Studio', registeredName: 'MecurixTech Limited', address: '12 Sample Close, Yaba, Lagos', email: 'studio@mecurixtech.example', phone: '+234 800 000 0003', payTo: 'Operating account, 0000000001', taxId: 'TIN 00000000-0001', footer: 'Payment is due within 14 days.' },
  },
  {
    id: 'sh', name: 'Shared services', kind: 'Cost centre', legalEntity: 'MecurixTech Limited', leadId: 'u13', slot: 4, invoicePrefix: 'MT',
    brand: { tradingName: 'MecurixTech', registeredName: 'MecurixTech Limited', address: '12 Sample Close, Yaba, Lagos', email: 'accounts@mecurixtech.example', phone: '+234 800 000 0004', payTo: 'Operating account, 0000000001', taxId: 'TIN 00000000-0001', footer: '' },
  },
];

type MemberSeed = [
  id: string, name: string, title: string, department: string, role: Member['accessRole'],
  units: 'all' | string[], manager: string | null, location: string, start: string, availability?: Member['availability'],
];

const MEMBER_SEEDS: MemberSeed[] = [
  ['u6', 'Ifeoma Nwosu', 'Chief executive', 'Leadership', 'owner', 'all', null, 'Lagos', '2021-02-01'],
  ['u13', 'Seun Alabi', 'Operations manager', 'Operations', 'admin', 'all', 'u6', 'Lagos', '2022-04-11'],
  ['u7', 'Halima Sani', 'Finance manager', 'Finance', 'finance_admin', 'all', 'u6', 'Abuja', '2022-08-15'],
  ['u8', 'Chidi Okonkwo', 'Financial controller', 'Finance', 'finance_reviewer', 'all', 'u6', 'Lagos', '2023-01-09', 'In a meeting'],
  ['u4', 'David Kim', 'Head of people', 'People', 'hr', 'all', 'u6', 'Lagos', '2024-01-15'],
  ['u10', 'Tobi Alade', 'Product lead, SchoolPaddi', 'Product', 'product_lead', ['sp'], 'u6', 'Ibadan', '2022-06-01'],
  ['u5', 'Emily Johnson', 'Engineering manager and Iventverse lead', 'Engineering', 'product_lead', ['iv', 'cs'], 'u6', 'Remote', '2023-06-01'],
  ['u12', 'Bayo Martins', 'Senior engineer', 'Engineering', 'staff', ['sp', 'iv', 'cs'], 'u5', 'Lagos', '2023-09-04'],
  ['u1', 'Sarah Chen', 'Software engineer', 'Engineering', 'staff', ['sp', 'iv'], 'u5', 'Remote', '2026-12-07'],
  ['u2', 'Michael Torres', 'Growth marketer', 'Marketing', 'staff', ['sp', 'iv'], 'u10', 'Lagos', '2026-11-16'],
  ['u3', 'Lisa Wang', 'Account executive', 'Sales', 'staff', ['sp'], 'u10', 'Lagos', '2026-12-14', 'Away'],
  ['u9', 'Zainab Bello', 'Customer support lead', 'Support', 'support', ['sp', 'iv', 'cs'], 'u13', 'Kano', '2023-03-20'],
  ['u11', 'Grace Effiong', 'External auditor', 'Finance', 'auditor', 'all', 'u8', 'Uyo', '2026-02-02'],
];

export const MEMBERS: Member[] = MEMBER_SEEDS.map(
  ([id, name, title, department, accessRole, unitIds, managerId, location, startDate, availability], i) => ({
    id, name, title, department, accessRole, unitIds, managerId, location, startDate,
    email: `${name.toLowerCase().split(' ')[0]}@mecurixtech.example`,
    phone: `+234 800 000 01${String(i).padStart(2, '0')}`,
    availability: availability ?? 'Available',
    status: 'active',
  })
);

export const TEAMS: Team[] = [
  { id: 't-eng', name: 'Engineering', purpose: 'Builds and runs every product.', leadId: 'u5', memberIds: ['u5', 'u12', 'u1', 'u10'], privacy: 'open', incomingShares: 'allow' },
  { id: 't-mkt', name: 'Marketing', purpose: 'Campaigns, content and launches.', leadId: 'u2', memberIds: ['u2', 'u10', 'u6'], privacy: 'open', incomingShares: 'allow' },
  { id: 't-sales', name: 'Sales', purpose: 'School and host acquisition.', leadId: 'u10', memberIds: ['u10', 'u3', 'u6'], privacy: 'open', incomingShares: 'allow' },
  { id: 't-sup', name: 'Customer support', purpose: 'First reply, fixes and follow-up.', leadId: 'u9', memberIds: ['u9', 'u13', 'u12'], privacy: 'open', incomingShares: 'allow' },
  { id: 't-fin', name: 'Finance', purpose: 'Books, billing and month-end.', leadId: 'u7', memberIds: ['u7', 'u8', 'u6', 'u11'], privacy: 'private', incomingShares: 'approval' },
  { id: 't-ppl', name: 'People operations', purpose: 'Hiring, pay and wellbeing.', leadId: 'u4', memberIds: ['u4', 'u6', 'u7'], privacy: 'private', incomingShares: 'blocked' },
  { id: 't-lead', name: 'Leadership', purpose: 'Quarterly plans and decisions.', leadId: 'u6', memberIds: ['u6', 'u13', 'u7', 'u8', 'u4', 'u10', 'u5'], privacy: 'private', incomingShares: 'approval' },
  { id: 't-exp', name: 'Expansion working group', purpose: 'New market research.', leadId: 'u6', memberIds: ['u6', 'u7'], privacy: 'hidden', incomingShares: 'blocked' },
];

export const ANNOUNCEMENTS: Announcement[] = [
  { id: 'an1', title: 'Quarter close starts Monday', body: 'Please upload receipts and update your goals by 30 December so finance can close Q4 on time.', by: 'u7', at: '2026-12-23T09:00:00Z' },
  { id: 'an2', title: 'Welcome Sarah and Lisa', body: 'Sarah joined Engineering and Lisa joined Sales this month. Say hello when you see them.', by: 'u4', at: '2026-12-14T08:30:00Z' },
  { id: 'an3', title: 'Office closed 1 January', body: 'Support cover is on the rota. Everyone else, enjoy the day.', by: 'u13', at: '2026-12-21T12:00:00Z' },
];

/* -------------------------------------------------------------- onboarding */

type PlanSeed = [
  title: string, description: string, phase: OnboardingTask['phase'], category: OnboardingTask['category'], owner: OnboardingTask['owner'], day: number,
];

const PLAN: PlanSeed[] = [
  ['Sign contract and tax forms', 'Contract, tax details and emergency contact.', 'Before day 1', 'Documents', 'HR', -5],
  ['Order laptop and accessories', 'Laptop, charger, headset and a monitor if you want one.', 'Before day 1', 'Equipment', 'IT', -4],
  ['Create email and single sign-on accounts', 'Email, chat and the tools your team uses.', 'Before day 1', 'Equipment', 'IT', -1],
  ['Meet your onboarding buddy', 'A 30 minute call to put a face to a name.', 'Week 1', 'Orientation', 'Manager', 1],
  ['Read the employee handbook', 'How we work, time off and who to ask.', 'Week 1', 'Documents', 'New hire', 2],
  ['Finish security training', 'Passwords, phishing and handling customer data.', 'Week 1', 'Training', 'New hire', 4],
  ['Ship a small first change', 'Something real, however small.', 'Week 1', 'Orientation', 'New hire', 5],
  ['Learn the products', 'Walk through SchoolPaddi and Iventverse as a customer would.', 'Week 2', 'Training', 'New hire', 9],
  ['Shadow two customer calls', 'Listen first. Note what surprised you.', 'Week 2', 'Orientation', 'Manager', 11],
  ['Complete compliance training', 'Data protection and anti-bribery modules.', 'Week 2', 'Training', 'New hire', 12],
  ['Agree your first 90 days', 'Three goals, written down with your manager.', 'First month', 'Orientation', 'Manager', 21],
  ['Give feedback on onboarding', 'Five questions. It shapes the next cohort.', 'First month', 'Documents', 'New hire', 28],
];

/** The standard checklist, dated from someone's first day. */
export const onboardingPlan = (memberId: string, buddyId: string, start: string, done: number[] = []): OnboardingPlan => ({
  memberId,
  buddyId,
  tasks: PLAN.map(([title, description, phase, category, owner, offset], i) => ({
    id: `${memberId}-ob${i + 1}`, title, description, phase, category, owner, due: addDays(start, offset), done: done.includes(i + 1),
  })),
});

export const ONBOARDING: OnboardingPlan[] = [
  onboardingPlan('u1', 'u12', '2026-12-07', [1, 2, 3, 4, 5, 7, 8]),
  onboardingPlan('u2', 'u10', '2026-11-16', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
  onboardingPlan('u3', 'u2', '2026-12-14', [1, 2, 4, 5]),
];

export const RESOURCES: Resource[] = [
  { id: 'r1', title: 'Employee handbook 2026', description: 'How we work, time off, expenses and who to ask.', type: 'PDF', category: 'Policy', uploadedAt: '2026-01-15', uploadedBy: 'u4' },
  { id: 'r2', title: 'Benefits overview', description: 'Health cover, pension and learning budget.', type: 'PDF', category: 'Benefits', uploadedAt: '2026-01-20', uploadedBy: 'u4' },
  { id: 'r3', title: 'Laptop and tools setup', description: 'Get from a sealed box to your first commit.', type: 'Document', category: 'IT', uploadedAt: '2026-02-01', uploadedBy: 'u5' },
  { id: 'r4', title: 'Why we build', description: 'A short film on the mission and the first customers.', type: 'Video', category: 'Culture', uploadedAt: '2026-02-10', uploadedBy: 'u6' },
  { id: 'r5', title: 'Product training portal', description: 'Every module, quiz and recorded demo.', type: 'Link', category: 'Training', uploadedAt: '2026-03-01', uploadedBy: 'u10' },
  { id: 'r6', title: 'Code of conduct', description: 'What we expect from each other and from partners.', type: 'PDF', category: 'Policy', uploadedAt: '2026-01-15', uploadedBy: 'u4' },
  { id: 'r7', title: 'Expense policy', description: 'Limits, receipts and how approval works.', type: 'PDF', category: 'Policy', uploadedAt: '2026-04-08', uploadedBy: 'u7' },
  { id: 'r8', title: 'Customer call recordings', description: 'Six calls worth hearing before your first one.', type: 'Video', category: 'Training', uploadedAt: '2026-09-22', uploadedBy: 'u9' },
];

/* ---------------------------------------------------------------- messages */

export const CONVERSATIONS: Conversation[] = [
  { id: 'c-eng', kind: 'team', name: 'Engineering', teamId: 't-eng', memberIds: [] },
  { id: 'c-mkt', kind: 'team', name: 'Marketing', teamId: 't-mkt', memberIds: [] },
  { id: 'c-sales', kind: 'team', name: 'Sales', teamId: 't-sales', memberIds: [] },
  { id: 'c-sup', kind: 'team', name: 'Customer support', teamId: 't-sup', memberIds: [] },
  { id: 'c-fin', kind: 'team', name: 'Finance', teamId: 't-fin', memberIds: [], protected: true },
  { id: 'c-ppl', kind: 'team', name: 'People operations', teamId: 't-ppl', memberIds: [], protected: true },
  { id: 'c-lead', kind: 'team', name: 'Leadership', teamId: 't-lead', memberIds: [] },
  { id: 'd-1', kind: 'dm', name: '', memberIds: ['u6', 'u7'] },
  { id: 'd-2', kind: 'dm', name: '', memberIds: ['u6', 'u10'] },
  { id: 'd-3', kind: 'dm', name: '', memberIds: ['u1', 'u12'] },
  { id: 'd-4', kind: 'dm', name: '', memberIds: ['u2', 'u10'] },
  { id: 'd-5', kind: 'dm', name: '', memberIds: ['u9', 'u12'] },
];

type MessageSeed = [room: string, author: string, at: string, body: string, extra?: Partial<Message>];

const MESSAGE_SEEDS: MessageSeed[] = [
  ['c-eng', 'u5', '2026-06-18T09:12:00Z', 'Architecture notes from this morning are attached. Please read before we split the work.', { attachments: [{ id: 'at1', kind: 'file', name: 'Architecture review June.pdf', size: 1840000, text: 'modular monolith tenant isolation ledger outbox' }] }],
  ['c-eng', 'u12', '2026-06-18T10:02:00Z', 'Clear. I will take the ledger boundary first.', { reactions: { '👍': ['u5', 'u10'] } }],
  ['c-eng', 'u5', '2026-12-21T08:45:00Z', 'Release 4.8 is ready for review. The report card export is the only risky part.', { pinned: true }],
  ['c-eng', 'u12', '2026-12-21T09:05:00Z', 'I ran it on the largest school. 1,240 cards in 38 seconds.', { attachments: [{ id: 'at2', kind: 'image', name: 'export-timing.png', size: 214000 }] }],
  ['c-eng', 'u1', '2026-12-21T09:20:00Z', 'That is a big jump from last month. Is the queue change in this release too?'],
  ['c-eng', 'u12', '2026-12-21T09:26:00Z', 'Yes, it went in on Friday. I left notes on the pull request.', { attachments: [{ id: 'at3', kind: 'link', name: 'example.com/release-notes/4-8' }] }],
  ['c-eng', 'u10', '2026-12-22T07:50:00Z', '@Sarah Chen could you pick up the empty state on the results page? Small one, good first change.', { reactions: { '👀': ['u1'] } }],
  ['c-eng', 'u1', '2026-12-22T08:03:00Z', 'On it. I will have something to look at this afternoon.', { reactions: { '🎉': ['u5', 'u12'] } }],
  ['c-eng', 'u5', '2026-12-23T15:40:00Z', '', { attachments: [{ id: 'at4', kind: 'voice', name: 'Voice note', duration: 42 }] }],

  ['c-mkt', 'u2', '2026-12-19T10:15:00Z', 'Second term campaign draft. Three angles, one budget. Tell me which one you would click.', { attachments: [{ id: 'at5', kind: 'file', name: 'Second term campaign.pptx', size: 5200000, text: 'resumption offer parents report cards' }] }],
  ['c-mkt', 'u10', '2026-12-19T11:02:00Z', 'The report card angle. Heads ask for it in every demo.'],
  ['c-mkt', 'u6', '2026-12-19T12:30:00Z', 'Agree. Can we show a real result instead of a promise?', { reactions: { '💯': ['u2', 'u10'] } }],
  ['c-mkt', 'u2', '2026-12-22T09:00:00Z', 'Schools keep asking whether parents can see results on a cheap phone. Is that something we can say yes to?', { reactions: { '🤔': ['u10'] } }],

  ['c-sales', 'u3', '2026-12-18T13:20:00Z', 'Demo done with Willowbank. They want pricing for 380 students by Friday.'],
  ['c-sales', 'u10', '2026-12-18T13:44:00Z', 'Use the standard per-term rate. If they commit for the year, come to me before you offer anything.'],
  ['c-sales', 'u3', '2026-12-23T16:10:00Z', 'Sent. They will decide after resumption.', { attachments: [{ id: 'at6', kind: 'sticker', name: 'Shipped' }] }],

  ['c-sup', 'u9', '2026-12-22T07:30:00Z', 'Two schools report the same upload error this morning. I have linked both cases.'],
  ['c-sup', 'u12', '2026-12-22T08:15:00Z', 'Found it. Files with a comma in the name fail. Fix goes out today.', { reactions: { '🙌': ['u9', 'u13'] } }],
  ['c-sup', 'u9', '2026-12-22T14:05:00Z', 'Confirmed fixed at Cedarbrook. Waiting on Harbour View.'],

  ['c-fin', 'u7', '2026-12-22T09:10:00Z', 'December statement is in up to the 23rd. A few lines still need a home.', { pinned: true }],
  ['c-fin', 'u8', '2026-12-22T09:40:00Z', 'I will review approvals after lunch. Anything above the limit first, please.'],
  ['c-fin', 'u7', '2026-12-23T11:20:00Z', 'Payroll for December is submitted.', { attachments: [{ id: 'at7', kind: 'file', name: 'December close checklist.xlsx', size: 48000, text: 'bank reconciliation accruals payroll' }] }],

  ['c-ppl', 'u4', '2026-12-21T10:00:00Z', 'Two onboarding plans are behind. I will speak to the managers today.'],
  ['c-ppl', 'u6', '2026-12-21T10:25:00Z', 'Thanks. Let me know if it is a tools problem.'],

  ['c-lead', 'u6', '2026-12-20T16:00:00Z', 'Q4 review is on the 30th. Bring your misses first, wins second.', { pinned: true }],
  ['c-lead', 'u10', '2026-12-20T17:12:00Z', 'SchoolPaddi will miss the churn goal by one school. I will write up why.'],
  ['c-lead', 'u5', '2026-12-21T07:55:00Z', 'Iventverse is ahead on hosts, behind on repeat events.'],

  ['d-1', 'u7', '2026-12-23T08:20:00Z', 'There is one payment above your limit waiting for approval. It is the server renewal.'],
  ['d-1', 'u6', '2026-12-23T08:52:00Z', 'Seen. I will look at it today.'],
  ['d-2', 'u10', '2026-12-22T18:05:00Z', 'Crestline is wobbling. Can you join the call on Tuesday?'],
  ['d-2', 'u6', '2026-12-22T18:30:00Z', 'Yes. Send me the history first so I am not asking them to repeat it.'],
  ['d-3', 'u12', '2026-12-08T09:00:00Z', 'Welcome. I am your buddy, so no question is too small.', { attachments: [{ id: 'at8', kind: 'file', name: 'First week map.pdf', size: 320000, text: 'accounts repositories who is who' }] }],
  ['d-3', 'u1', '2026-12-08T09:14:00Z', 'Thank you. First one: where do I find the staging logins?'],
  ['d-3', 'u12', '2026-12-08T09:16:00Z', 'In the password manager, under Engineering. I have just shared it with you.'],
  ['d-4', 'u10', '2026-12-21T12:00:00Z', 'Loved the draft. Tighten the headline and we can book it.'],
  ['d-5', 'u9', '2026-12-22T07:34:00Z', 'Is the upload bug something you can look at now? Harbour View cannot publish results.'],
  ['d-5', 'u12', '2026-12-22T07:41:00Z', 'Looking now.'],
];

export const MESSAGES: Message[] = [
  ...MESSAGE_SEEDS.map(([conversationId, authorId, at, body, extra], i) => ({
    id: `m${i + 1}`, conversationId, authorId, at, body, attachments: [], reactions: {}, ...extra,
  })),
  {
    id: 'm-r1', conversationId: 'c-eng', authorId: 'u10', at: '2026-12-21T09:15:00Z', body: 'Can we get that number into the campaign?', parentId: 'm4', attachments: [], reactions: {},
  },
  {
    id: 'm-r2', conversationId: 'c-eng', authorId: 'u12', at: '2026-12-21T09:18:00Z', body: 'Yes. Say "under a minute" and we are safe.', parentId: 'm4', attachments: [], reactions: { '👍': ['u10'] },
  },
  {
    id: 'm-f1', conversationId: 'c-eng', authorId: 'u2', at: '2026-12-22T09:30:00Z', body: '', attachments: [], reactions: {},
    forwarded: {
      from: 'Marketing', sharedBy: 'u2', note: 'Can someone tell me if this is true today?',
      items: [{ author: 'Michael Torres', at: '2026-12-22T09:00:00Z', body: 'Schools keep asking whether parents can see results on a cheap phone. Is that something we can say yes to?', attachments: [], redacted: false }],
    },
  },
];
