/* Where every public page is, for the bar at the top and the links at the bottom. */

export interface SiteLink {
  label: string;
  to: string;
  note?: string;
}

export const MENUS: Array<{ label: string; items: SiteLink[] }> = [
  {
    label: 'Product',
    items: [
      { label: 'Tasks and projects', note: 'Who is doing what, and by when', to: '/#show-work' },
      { label: 'Approvals', note: 'A second person for the big decisions', to: '/#show-approvals' },
      { label: 'Finance', note: 'Invoices, budgets, bank matching, statements', to: '/#show-finance' },
      { label: 'Customers', note: 'From the first call to the renewal', to: '/#show-customers' },
      { label: 'People and onboarding', note: 'A clear first month for every new person', to: '/#show-people' },
    ],
  },
  {
    label: 'Who it is for',
    items: [
      { label: 'Owners', note: 'See the whole company in one look', to: '/use-cases#owner' },
      { label: 'Finance teams', note: 'Books that explain themselves', to: '/use-cases#finance' },
      { label: 'Team leads', note: 'Know what is late before you ask', to: '/use-cases#leads' },
      { label: 'HR and new people', note: 'Nobody arrives to an empty desk', to: '/use-cases#people' },
    ],
  },
  {
    label: 'Resources',
    items: [
      { label: 'Help centre', note: 'Short answers, step by step', to: '/help' },
      { label: 'Template library', note: 'Ready plans you can copy', to: '/templates' },
      { label: 'Use cases', note: 'A normal week, role by role', to: '/use-cases' },
      { label: "What's new", note: 'What works today and what is next', to: '/changelog' },
    ],
  },
];

export const FOOTER: Array<{ title: string; links: SiteLink[] }> = [
  { title: 'Company', links: [{ label: 'About us', to: '/about' }, { label: 'Contact', to: '/contact' }] },
  {
    title: 'Resources',
    links: [
      { label: 'Help centre', to: '/help' },
      { label: 'Template library', to: '/templates' },
      { label: 'Use cases', to: '/use-cases' },
      { label: "What's new", to: '/changelog' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Privacy policy', to: '/privacy' },
      { label: 'Terms of use', to: '/terms' },
      { label: 'Terms and conditions', to: '/terms-and-conditions' },
    ],
  },
];

export const SUPPORT_EMAIL = 'support@onboad.com';
