import React from 'react';
import { LegalPage, type Clause } from '../components/public/Legal';

const CLAUSES: Clause[] = [
  {
    id: 'fees', title: 'Subscription and fees',
    body: (
      <>
        <p>A new organisation starts with a free 14-day trial. No card is needed to begin it.</p>
        <p>After that, access to Onboad is provided under the plan, price and number of users shown to you before you subscribe or in your signed order form. Fees are in Nigerian naira unless stated otherwise, exclude applicable taxes such as VAT, and may be changed with at least 30 days’ notice.</p>
      </>
    ),
  },
  { id: 'billing', title: 'Billing and renewal', body: <p>Fees are billed in advance for each billing period and renew automatically until cancelled. Late payment may lead to suspension after notice.</p> },
  { id: 'cancel', title: 'Cancellation and refunds', body: <p>Your organisation may cancel at any time and keep access until the end of the paid period. Fees already paid are not refundable unless the law requires or we agree in writing.</p> },
  { id: 'customer', title: 'Customer responsibilities', body: <p>Your organisation is responsible for the accuracy and lawfulness of the data it enters, for informing its people and customers how their data is used, for assigning roles correctly, and for complying with employment and data protection laws.</p> },
  { id: 'data', title: 'Data on termination', body: <p>Before closing an account, admins can export their organisation’s data. After closure we delete or anonymise it as described in the Privacy Policy, subject to legal retention duties.</p> },
  { id: 'support', title: 'Support', body: <p>We provide reasonable support by email during our stated support hours. Priority support or service levels, if any, are set out in a separate agreement.</p> },
  { id: 'confidential', title: 'Confidentiality', body: <p>Each party will protect the other’s non-public information and use it only for the purposes of this agreement.</p> },
  { id: 'disclaimers', title: 'Disclaimers', body: <p>Onboad is provided “as is” and “as available”. We do not warrant that it will be error-free or that it will meet every legal or HR requirement of your organisation.</p> },
  { id: 'liability', title: 'Limitation of liability', body: <p>To the extent the law allows, Onboad is not liable for indirect or consequential loss, lost profits or lost data. Our total liability for any claim is limited to the fees paid in the three months before the claim arose.</p> },
  { id: 'indemnity', title: 'Indemnity', body: <p>Your organisation will cover losses and claims arising from its breach of these terms, its unlawful use of the service or the content it uploads.</p> },
  { id: 'force', title: 'Force majeure', body: <p>Neither party is liable for delays or failures caused by events beyond its reasonable control.</p> },
  { id: 'law', title: 'Governing law and disputes', body: <p>These terms are governed by the laws of the Federal Republic of Nigeria. The parties will first try to settle disputes in good faith. Failing that, the courts of Rivers State, Nigeria, have jurisdiction.</p> },
  { id: 'general', title: 'General', body: <p>If part of these terms is unenforceable, the rest remains in force. These terms are the entire agreement on this subject and may not be transferred without written consent.</p> },
];

const TermsAndConditions: React.FC = () => (
  <LegalPage
    title="Terms and conditions"
    description="The commercial agreement for Onboad: trial, fees, renewal, cancellation, support, liability and governing law."
    lead="The commercial agreement between your organisation and MecurixTech for Onboad. It applies together with the Terms of Use and the Privacy Policy."
    updated="30 December 2026"
    short={['You start with 14 free days and no card.', 'You can cancel at any time and keep access until the paid period ends.', 'You can take your data with you before you close the account.', 'Nigerian law applies.']}
    clauses={CLAUSES}
  />
);

export default TermsAndConditions;
