import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Landing from './pages/Landing';
import { PublicLayout } from './components/public/Public';
import SignIn from './pages/auth/SignIn';
import SignUp from './pages/auth/SignUp';
import SecondStep from './pages/auth/SecondStep';
import { ForgotPassword, RecoverSecondStep, ResetPassword, VerifyEmail } from './pages/auth/Links';
import Invite from './pages/auth/Invite';
import { ChooseCompany, CreateCompany } from './pages/auth/Companies';
import { RequireSession, SessionProvider, homeFor, useSession } from './context/SessionContext';
import { ToastProvider } from './context/ToastContext';
import { lastPath } from './context/WorkspaceContext';
import AppHost, { OpenApp } from './components/shell/AppHost';
import NotReady from './components/shell/NotReady';
import WorkspaceLayout, { Guard } from './components/shell/WorkspaceLayout';
import type { Permission } from './lib/access';
import { isSample, laterFor } from './lib/later';
import { inApp } from './lib/pwa';

/** Loads one named page from a file that holds several. */
const named = <P extends object, K extends string>(load: () => Promise<Record<K, React.ComponentType<P>>>, name: K) =>
  lazy(() => load().then((file) => ({ default: file[name] })));

const About = lazy(() => import('./pages/About'));
const Contact = lazy(() => import('./pages/Contact'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Terms = lazy(() => import('./pages/Terms'));
const TermsAndConditions = lazy(() => import('./pages/TermsAndConditions'));
const Help = lazy(() => import('./pages/public/Help'));
const Templates = lazy(() => import('./pages/public/Templates'));
const UseCases = lazy(() => import('./pages/public/UseCases'));
const Changelog = lazy(() => import('./pages/public/Changelog'));

const Security = lazy(() => import('./pages/auth/Security'));
const SampleProvider = named(() => import('./context/SampleContext'), 'SampleProvider');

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
const Accounts = lazy(() => import('./pages/workspace/finance/Accounts'));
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

/**
 * Pages inside a company. Those with `need` open only for roles that hold one
 * of them. Those in LATER wait for a part of the backend that is not built yet.
 */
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
  { path: 'finance/accounts', page: Accounts, need: ['ledger.view'] },
  { path: 'finance/transactions', page: Transactions, need: ['ledger.view'] },
  { path: 'finance/reconciliation', page: Reconciliation, need: ['ledger.view'] },
  { path: 'finance/import', page: Import, need: ['finance.import'] },
  { path: 'finance/invoices', page: Invoices, need: ['invoice.view'] },
  { path: 'finance/invoices/:id', page: InvoiceDetail, need: ['invoice.view'] },
  { path: 'finance/receipts', page: Receipts, need: ['ledger.view', 'invoice.view'] },
  { path: 'finance/receipts/:id', page: ReceiptDetail, need: ['ledger.view', 'invoice.view'] },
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
const MOVED: Record<string, string> = { '/dashboard': '', '/tasks': 'work/tasks', '/team': 'people', '/reports': 'reports', '/resources': 'resources', '/profile': 'profile' };
const Moved: React.FC = () => {
  const { me } = useSession();
  const { pathname, search } = useLocation();
  if (!me) return null;
  const home = homeFor(me, null, lastPath());
  const slug = home.match(/^\/o\/([^/?]+)/)?.[1];
  return <Navigate to={slug && MOVED[pathname] ? `/o/${slug}/${MOVED[pathname]}${search}` : home} replace />;
};
const Home: React.FC = () => <Navigate to={`/o/${useLocation().pathname.split('/')[2]}/home`} replace />;

/** The same page under a new address, with whatever came after the question mark. */
const To: React.FC<{ path: string }> = ({ path }) => <Navigate to={path + useLocation().search} replace />;

const App: React.FC = () => (
  <BrowserRouter>
    <Routes>
      <Route element={<PublicLayout />}>
        {/* The installed app has no website in it. */}
        <Route path="/" element={inApp() ? <Navigate to="/app" replace /> : <Landing />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/help" element={<Help />} />
        <Route path="/templates" element={<Templates />} />
        <Route path="/use-cases" element={<UseCases />} />
        <Route path="/changelog" element={<Changelog />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
      </Route>
      <Route path="/signin" element={<To path="/sign-in" />} />
      <Route path="/signup" element={<To path="/sign-up" />} />
      <Route element={<ToastProvider><SessionProvider /></ToastProvider>}>
        <Route element={<AppHost />}>
          <Route path="/sign-up" element={<SignUp />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/sign-in/code" element={<SecondStep />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/recover-second-step" element={<RecoverSecondStep />} />
          <Route path="/invite" element={<Invite />} />
          <Route element={<RequireSession />}>
            <Route path="/app" element={<OpenApp />} />
            <Route path="/create-company" element={<CreateCompany />} />
            <Route path="/choose-company" element={<ChooseCompany />} />
            <Route path="/account/security" element={<Suspense fallback={null}><Security /></Suspense>} />
            {Object.keys(MOVED).map((path) => <Route key={path} path={path} element={<Moved />} />)}
            <Route path="/o/:org" element={<WorkspaceLayout />}>
              {PAGES.map(({ path, page: Page, need }) => {
                const later = laterFor(path);
                const page = later ? <NotReady page={later} /> : isSample(path) ? <SampleProvider><Page /></SampleProvider> : <Page />;
                return <Route key={path} path={path} element={need ? <Guard need={need}>{page}</Guard> : page} />;
              })}
              <Route path="*" element={<Home />} />
              <Route index element={<Home />} />
            </Route>
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </BrowserRouter>
);

export default App;
