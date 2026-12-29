import type { Method } from '../lib/api/client';
import { approvalRoutes } from './approvals';
import { authRoutes, signedIn } from './auth';
import { bankRoutes } from './bank';
import { budgetRoutes } from './budgets';
import { invoiceRoutes } from './invoices';
import { OrgCall, match, no, type Reply, type Route } from './kernel';
import { moneyRoutes } from './money';
import { companyRoutes, peopleRoutes } from './people';
import { reportRoutes } from './reports';
import { store } from './store';
import { customerRoutes, goalRoutes, projectRoutes, taskRoutes } from './work';

const ORG_ROUTES: Array<Route<OrgCall>> = [
  ...companyRoutes, ...peopleRoutes, ...customerRoutes, ...projectRoutes, ...taskRoutes, ...goalRoutes, ...approvalRoutes, ...moneyRoutes, ...invoiceRoutes, ...bankRoutes, ...budgetRoutes, ...reportRoutes,
];

/** What the backend would answer, after the short wait a real one has. */
export const answer = async (method: Method, address: string, body: unknown, headers: Record<string, string>): Promise<Reply> => {
  const [path, search = ''] = address.split('?');
  const q = new URLSearchParams(search);
  await new Promise((resolve) => window.setTimeout(resolve, method === 'GET' ? 40 : 160));

  const person = match(authRoutes, method, path);
  if (person) return person.run({ params: person.params, q, body, headers });

  const [, orgs, org, ...rest] = path.split('/');
  const route = orgs === 'orgs' && org ? match(ORG_ROUTES, method, `/${rest.join('/')}`) : null;
  if (!route) throw no(404, 'not_found', 'We could not find that.');
  const me = store.get(org)?.members.find((m) => m.id === signedIn() && m.status === 'active');
  if (!me) throw no(404, 'not_found', 'We could not find that company.');
  return route.run(new OrgCall(org, me, route.params, q, body, headers));
};
