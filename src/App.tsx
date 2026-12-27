import React, { lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Landing from './pages/Landing';
import SignIn from './pages/SignIn';
import SignUp from './pages/SignUp';
import About from './pages/About';
import Privacy from './pages/Privacy';
import Terms from './pages/Terms';
import TermsAndConditions from './pages/TermsAndConditions';
import Contact from './pages/Contact';
import { DEFAULT_ORG, lastSafePath } from './context/WorkspaceContext';
import WorkspaceLayout, { Guard } from './components/shell/WorkspaceLayout';
import type { Permission } from './lib/access';

/** Loads one named page from a file that holds several. */
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((file) => ({ default: file[name] })));

const Today = lazy(() => import('./pages/workspace/home/Today'));
const Approvals = lazy(() => import('./pages/workspace/home/Approvals'));

const Tasks = lazy(() => import('./pages/workspace/work/Tasks'));
const Projects = lazy(() => import('./pages/workspace/work/Projects'));
const ProjectDetail = named(() => import('./pages/workspace/work/Projects'), 'ProjectDetail');
const Calendar = lazy(() => import('./pages/workspace/work/Calendar'));
const Goals = lazy(() => import('./pages/workspace/work/Goals'));
const Review = lazy(() => import('./pages/workspace/work/Review'));
const Onboarding = lazy(() => import('./pages/workspace/work/Onboarding'));

const Messages = lazy(() => import('./pages/workspace/messages/Messages'));

const Overview = lazy(() => import('./pages/workspace/finance/Overview'));
const Transactions = lazy(() => import('./pages/workspace/finance/Transactions'));
const Reconciliation = lazy(() => import('./pages/workspace/finance/Reconciliation'));
const Import = lazy(() => import('./pages/workspace/finance/Import'));
const Invoices = lazy(() => import('./pages/workspace/finance/Invoices'));
const InvoiceDetail = named(() => import('./pages/workspace/finance/Invoices'), 'InvoiceDetail');
const Receipts = lazy(() => import('./pages/workspace/finance/Receipts'));
const ReceiptDetail = named(() => import('./pages/workspace/finance/Receipts'), 'ReceiptDetail');
const Budgets = lazy(() => import('./pages/workspace/finance/Budgets'));
const Expenses = lazy(() => import('./pages/workspace/finance/Expenses'));
const Activities = lazy(() => import('./pages/workspace/finance/Activities'));
const Payroll = lazy(() => import('./pages/workspace/finance/Payroll'));
const MyPay = named(() => import('./pages/workspace/finance/Payroll'), 'MyPay');
const Statements = lazy(() => import('./pages/workspace/finance/Statements'));

const Customers = lazy(() => import('./pages/workspace/more/Customers'));
const CustomerDetail = named(() => import('./pages/workspace/more/Customers'), 'CustomerDetail');
const Support = lazy(() => import('./pages/workspace/more/Support'));
const Documents = lazy(() => import('./pages/workspace/more/Documents'));
const Contracts = lazy(() => import('./pages/workspace/more/Contracts'));
const Tables = lazy(() => import('./pages/workspace/more/Tables'));
const TableDetail = named(() => import('./pages/workspace/more/Tables'), 'TableDetail');
const People = lazy(() => import('./pages/workspace/People'));
const Resources = lazy(() => import('./pages/workspace/Resources'));
const Reports = lazy(() => import('./pages/workspace/Reports'));
const Rules = lazy(() => import('./pages/workspace/Rules'));
const Settings = lazy(() => import('./pages/workspace/Settings'));
const Search = lazy(() => import('./pages/workspace/Search'));
const Profile = lazy(() => import('./pages/workspace/Profile'));

/** Pages inside a company. Those with `need` open only for roles that hold one of them. */
const PAGES: Array<{ path: string; page: React.ComponentType; need?: Permission[] }> = [
  { path: 'home', page: Today },
  { path: 'home/approvals', page: Approvals },
  { path: 'work/tasks', page: Tasks },
  { path: 'work/projects', page: Projects },
  { path: 'work/projects/:id', page: ProjectDetail },
  { path: 'work/calendar', page: Calendar },
  { path: 'work/goals', page: Goals },
  { path: 'work/review', page: Review },
  { path: 'work/onboarding', page: Onboarding },
  { path: 'messages', page: Messages },
  { path: 'messages/:roomId', page: Messages },
  { path: 'finance', page: Overview, need: ['finance.overview'] },
  { path: 'finance/transactions', page: Transactions, need: ['ledger.view'] },
  { path: 'finance/reconciliation', page: Reconciliation, need: ['ledger.view'] },
  { path: 'finance/import', page: Import, need: ['finance.import'] },
  { path: 'finance/invoices', page: Invoices, need: ['invoice.view'] },
  { path: 'finance/invoices/:id', page: InvoiceDetail, need: ['invoice.view'] },
  { path: 'finance/receipts', page: Receipts, need: ['ledger.view'] },
  { path: 'finance/receipts/:id', page: ReceiptDetail, need: ['ledger.view'] },
  { path: 'finance/budgets', page: Budgets, need: ['budget.view'] },
  { path: 'finance/expenses', page: Expenses },
  { path: 'finance/activities', page: Activities, need: ['finance.overview'] },
  { path: 'finance/payroll', page: Payroll, need: ['payroll.view'] },
  { path: 'finance/my-pay', page: MyPay },
  { path: 'finance/reports', page: Statements, need: ['reports.finance'] },
  { path: 'customers', page: Customers, need: ['customers.view'] },
  { path: 'customers/:id', page: CustomerDetail, need: ['customers.view'] },
  { path: 'support', page: Support, need: ['support.view'] },
  { path: 'people', page: People },
  { path: 'people/teams', page: People },
  { path: 'documents', page: Documents },
  { path: 'documents/:cabinetId', page: Documents },
  { path: 'contracts', page: Contracts, need: ['contracts.view'] },
  { path: 'tables', page: Tables, need: ['tables.view'] },
  { path: 'tables/:id', page: TableDetail, need: ['tables.view'] },
  { path: 'resources', page: Resources },
  { path: 'reports', page: Reports, need: ['reports.view'] },
  { path: 'rules', page: Rules, need: ['settings.view'] },
  { path: 'settings', page: Settings, need: ['settings.view', 'audit.view'] },
  { path: 'search', page: Search },
  { path: 'profile', page: Profile },
];

/** Addresses from before companies had their own space. */
const MOVED: Record<string, string> = { '/tasks': 'work/tasks', '/team': 'people', '/reports': 'reports', '/resources': 'resources', '/profile': 'profile' };
const Moved: React.FC = () => {
  const { pathname, search } = useLocation();
  return <Navigate to={`/o/${DEFAULT_ORG}/${MOVED[pathname] ?? 'home'}${search}`} replace />;
};
const Home: React.FC = () => {
  const [, , org = DEFAULT_ORG] = useLocation().pathname.split('/');
  return <Navigate to={`/o/${org}/home`} replace />;
};

const App: React.FC = () => (
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/about" element={<About />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/signin" element={<SignIn />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/dashboard" element={<Navigate to={lastSafePath()} replace />} />
      {Object.keys(MOVED).map((path) => <Route key={path} path={path} element={<Moved />} />)}
      <Route path="/o/:org" element={<WorkspaceLayout />}>
        {PAGES.map(({ path, page: Page, need }) => (
          <Route key={path} path={path} element={need ? <Guard need={need}><Page /></Guard> : <Page />} />
        ))}
        <Route path="*" element={<Home />} />
        <Route index element={<Home />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </BrowserRouter>
);

export default App;
