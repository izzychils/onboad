import React from 'react';
import { Link } from 'react-router-dom';
import { LegalPage, type Clause } from '../components/public/Legal';

const CLAUSES: Clause[] = [
  { id: 'who', title: 'Who is responsible', body: <p>Your organisation decides what is entered in its workspace and is the data controller for it. Onboad provides the platform and acts as a data processor for that content. For account and usage data about the platform itself, we are the controller.</p> },
  {
    id: 'collect', title: 'Information we collect',
    body: (
      <ul>
        <li><strong>Account and profile data:</strong> name, work email, phone number, picture, job title, department, manager, first day and role.</li>
        <li><strong>Work data:</strong> tasks, projects, goals, comments, onboarding steps, approvals and the dates that belong to them.</li>
        <li><strong>Financial records your organisation keeps:</strong> transactions, invoices, receipts, budgets, expense requests and bank statement lines it brings in. We do not ask for bank passwords or card details.</li>
        <li><strong>Customer records your organisation keeps:</strong> the names, contact details, stage, follow-ups and invoices of the people and companies it works with.</li>
        <li><strong>Reports:</strong> figures worked out from the above, such as work finished on time, or revenue and costs.</li>
        <li><strong>Security data:</strong> sign-in times, the browser and device used, and a record of who changed what.</li>
      </ul>
    ),
  },
  {
    id: 'use', title: 'How we use information',
    body: (
      <ul>
        <li>To show each person their work, and to let people with the right role see the work, records and reports they are responsible for.</li>
        <li>To send emails the service needs, such as confirming an address, an invitation, a password reset, a security notice or an onboarding reminder.</li>
        <li>To secure the service, support users and fix problems.</li>
        <li>To improve the product using aggregated, non-identifying statistics.</li>
      </ul>
    ),
  },
  { id: 'see', title: 'Who can see your information', body: <p>Inside your organisation, what someone sees depends on the role and the units they were given. Owners and admins choose these. Colleagues can see each other in the directory, and your organisation decides whether contact details are shown there. Our staff access data only when needed for support or security. We do not sell personal data.</p> },
  { id: 'providers', title: 'Service providers', body: <p>We use trusted providers for hosting, storage, email and notifications. They may process data only on our instructions and must protect it.</p> },
  { id: 'cookies', title: 'Cookies', body: <p>When you sign in, we set one cookie that keeps you signed in: for 12 hours, or for 30 days if you ask us to remember you. The site also keeps small choices on your own device, such as the view you used last. We do not use advertising cookies.</p> },
  { id: 'security', title: 'Storage and security', body: <p>We use encryption in transit, role-based access control and backups. People can add a second step to their sign-in. Data may be processed outside Nigeria, and where that happens we require protection equal to the NDPA standard.</p> },
  { id: 'retention', title: 'Retention', body: <p>Data is kept while your organisation uses Onboad and as long as the law requires. When an organisation ends its account, or on a valid instruction from the employer, we delete or anonymise the data within a reasonable time.</p> },
  { id: 'rights', title: 'Your rights', body: <p>You may ask to access, correct, delete, restrict or export your personal data, object to processing and withdraw consent. For information your employer or a company you deal with keeps in Onboad, please contact them first. You may also <Link to="/contact">contact us</Link>, and you may complain to the Nigeria Data Protection Commission.</p> },
  { id: 'children', title: 'Children', body: <p>Onboad is for working adults. We do not knowingly collect data from anyone under 18.</p> },
  { id: 'changes', title: 'Changes', body: <p>We may update this policy and will notify users in the product or by email.</p> },
];

const Privacy: React.FC = () => (
  <LegalPage
    title="Privacy policy"
    description="What Onboad collects, why, who can see it and your rights under the Nigeria Data Protection Act."
    lead="What we collect, why we need it, who can see it, and your rights under the Nigeria Data Protection Act (NDPA). “We” means Onboad."
    updated="30 December 2026"
    short={['Your organisation’s records belong to your organisation.', 'People see only what their role allows.', 'We never sell personal data or use advertising cookies.', 'You can ask to see, correct, export or delete your data.']}
    clauses={CLAUSES}
  />
);

export default Privacy;
