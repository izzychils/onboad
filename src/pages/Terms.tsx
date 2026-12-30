import React from 'react';
import { LegalPage, type Clause } from '../components/public/Legal';

const CLAUSES: Clause[] = [
  { id: 'who', title: 'Who can use it', body: <p>Onboad is for organisations and the people who work for them. You must be 18 or older. If you sign up for an organisation, you confirm you have authority to bind it.</p> },
  {
    id: 'roles', title: 'Roles and access',
    body: (
      <ul>
        <li><strong>Everyone</strong> can work on their own tasks, see their own onboarding steps and ask for an expense.</li>
        <li><strong>Other roles</strong>, such as Finance admin, HR, Product lead or Auditor, open more pages and records.</li>
        <li><strong>Owners and admins</strong> invite people, choose roles and units, and change the organisation’s settings.</li>
        <li>The organisation is responsible for giving the right role to the right person and for removing access when someone leaves.</li>
      </ul>
    ),
  },
  { id: 'account', title: 'Your account', body: <p>Keep your sign-in details and recovery codes secure. You are responsible for activity under your account and must tell us promptly of any suspected misuse.</p> },
  {
    id: 'use', title: 'Acceptable use',
    body: (
      <>
        <p>You agree not to:</p>
        <ul>
          <li>upload unlawful, infringing, harmful or confidential material you have no right to share;</li>
          <li>use comments, reminders or reports to harass, discriminate against or unfairly target any person;</li>
          <li>access data you are not authorised to see, or try to bypass role restrictions;</li>
          <li>interfere with, scrape, copy or reverse-engineer the service;</li>
          <li>upload malware or anything that could damage the platform or other users.</li>
        </ul>
      </>
    ),
  },
  { id: 'your-content', title: 'Content you enter', body: <p>Your organisation keeps ownership of the tasks, records and files it enters. You give us a limited licence to host and process them to provide the service. The organisation is responsible for making sure it has the right to enter them, and the lawful basis to process data about its people and customers.</p> },
  { id: 'money', title: 'Financial records', body: <p>Onboad records money your organisation has already received or paid. It does not take, hold or send money, and it is not a bank or a payment service. Statements are worked out from what your organisation enters, so check them with your accountant before you rely on them for tax or legal filings.</p> },
  { id: 'reports', title: 'Reports and analytics', body: <p>Team figures, such as work finished on time, are decision aids based on the data entered. They should not be the only basis for employment decisions such as discipline or dismissal.</p> },
  { id: 'samples', title: 'Examples', body: <p>The company, people and figures shown in the tour on our home page are made up for explanation. They do not represent real people or results. Pages marked “Coming soon” are not part of the service yet.</p> },
  { id: 'property', title: 'Our property', body: <p>Onboad, its software, design, name and logo belong to MecurixTech.</p> },
  { id: 'availability', title: 'Availability and changes', body: <p>We work to keep the service available but do not promise uninterrupted access. We may improve, change or retire features with reasonable notice.</p> },
  { id: 'ending', title: 'Suspension and ending', body: <p>We may suspend or end access for breach of these terms or the law. You may stop using the service at any time.</p> },
];

const Terms: React.FC = () => (
  <LegalPage
    title="Terms of use"
    description="The rules for using Onboad: who can use it, roles, acceptable use, your content and financial records."
    lead="The rules for using Onboad. By using it, you agree to them."
    updated="30 December 2026"
    short={['What you enter stays yours.', 'Give each person the right role, and remove it when they leave.', 'Onboad keeps financial records. It never moves money.', 'Be fair to people, and do not try to see what you should not.']}
    clauses={CLAUSES}
  />
);

export default Terms;
