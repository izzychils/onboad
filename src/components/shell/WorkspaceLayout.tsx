import React, { Suspense, useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { MotionConfig, motion } from 'framer-motion';
import { Lock } from 'lucide-react';
import { DEFAULT_ORG, WorkspaceProvider, companyExists, useWorkspace } from '../../context/WorkspaceContext';
import { ToastProvider } from '../../context/ToastContext';
import type { Permission } from '../../lib/access';
import { useOrgPath } from '../../lib/hooks';
import { Empty, LinkButton, Page } from '../ui/kit';
import { CommandPalette } from './CommandPalette';
import { MobileNav, SubNav } from './MobileNav';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import '../../styles/kit.css';
import '../../styles/shell.css';
import '../../styles/modules.css';
import '../../styles/work.css';
import '../../styles/finance.css';
import '../../styles/more.css';

const Loading: React.FC = () => (
  <div className="ob-page" aria-busy="true" aria-label="Loading">
    <span className="ob-skeleton is-title" />
    <div className="ob-stats">
      {[0, 1, 2, 3].map((i) => <span key={i} className="ob-skeleton is-tile" />)}
    </div>
    <span className="ob-skeleton is-panel" />
  </div>
);

/** Says only that the page is not open to them, never what is on it. */
export const AccessDenied: React.FC = () => {
  const { to } = useOrgPath();
  return (
    <Page title="No access">
      <Empty icon={Lock} title="This page is not open to your role" action={<LinkButton to={to('home')} tone="ink">Back to Home</LinkButton>}>
        If you need it for your work, ask an organisation admin to change your role.
      </Empty>
    </Page>
  );
};

export const Guard: React.FC<{ need: Permission[]; children: React.ReactElement }> = ({ need, children }) => {
  const { can } = useWorkspace();
  return need.some(can) ? children : <AccessDenied />;
};

const Shell: React.FC = () => {
  const { org, me, prefs, setPrefs } = useWorkspace();
  const { pathname, search } = useLocation();
  const [finding, setFinding] = useState(false);

  // Signing back in returns people to the page they were on.
  useEffect(() => {
    const params = new URLSearchParams(search);
    params.delete('new');
    const query = params.toString();
    setPrefs({ lastPath: pathname + (query ? `?${query}` : '') });
  }, [pathname, search, setPrefs]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setFinding((open) => !open);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`ob-app ${prefs.collapsed ? 'is-collapsed' : ''}`}>
      <a className="ob-skip" href="#main">Skip to content</a>
      <div className="ob-backdrop" aria-hidden>
        <span />
        <span />
        <span />
        <i />
      </div>
      <Sidebar />
      <div className="ob-body">
        <TopBar onSearch={() => setFinding(true)} />
        <SubNav />
        {/* A new company or person means new data, so every page starts again. */}
        <main id="main" key={`${org}:${me.id}`} tabIndex={-1}>
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </main>
        <motion.p className="ob-sample" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }}>
          Sample workspace. Changes are saved in this browser only. <Link to={`/o/${org}/settings?tab=data`}>Reset</Link>
        </motion.p>
      </div>
      <MobileNav />
      <CommandPalette open={finding} onClose={() => setFinding(false)} />
    </div>
  );
};

const WorkspaceLayout: React.FC = () => {
  const { org = DEFAULT_ORG } = useParams();
  if (!companyExists(org)) return <Navigate to={`/o/${DEFAULT_ORG}/home`} replace />;
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <WorkspaceProvider org={org}>
          <Shell />
        </WorkspaceProvider>
      </ToastProvider>
    </MotionConfig>
  );
};

export default WorkspaceLayout;
