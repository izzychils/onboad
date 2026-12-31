import React, { useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CloudOff, RotateCw, Sparkles } from 'lucide-react';
import { homeFor, useSession } from '../../context/SessionContext';
import { lastPath } from '../../context/WorkspaceContext';
import { refresh } from '../../lib/api/query';
import { checkIn } from '../../lib/push';
import { describeApp, onWorkerNews, startWorker } from '../../lib/pwa';
import { Button, Empty } from '../ui/kit';

const opened = window.location.href;
const RELOADED = 'onboad.reloaded';

interface LaunchQueue {
  setConsumer: (hear: (launch: { targetURL?: string }) => void) => void;
}

/** Pages sit behind this, so one that cannot open never leaves an empty screen. */
export class PageBoundary extends React.Component<{ at: string; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(before: { at: string }) {
    if (before.at !== this.props.at && this.state.failed) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const offline = !navigator.onLine;
    return (
      <Empty icon={offline ? CloudOff : RotateCw} title={offline ? 'This page needs a connection' : 'This page could not open'} action={<Button tone="ink" icon={RotateCw} onClick={() => window.location.reload()}>Try again</Button>}>
        {offline ? 'It is not saved on this device yet. Connect to the internet and try again.' : 'Please try again. If it keeps happening, write to support@onboad.com.'}
      </Empty>
    );
  }
}

/**
 * Around signing in and the workspace, and never around the website. It makes
 * these pages installable, and passes on what the service worker says.
 */
const AppHost: React.FC = () => {
  const { status, me, reload } = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [newer, setNewer] = useState(false);
  const go = useRef(navigate);
  go.current = navigate;

  useEffect(() => {
    const stop = [
      describeApp(),
      startWorker(),
      onWorkerNews((news) => {
        if (news.type === 'open') go.current(news.url);
        else if (news.type === 'news') void refresh('/alerts');
        else setNewer(true);
      }),
    ];
    return () => stop.forEach((end) => end());
  }, []);

  // Opening the app again brings back the window that is open. A shortcut also says where to go.
  useEffect(() => {
    let first = true;
    (window as { launchQueue?: LaunchQueue }).launchQueue?.setConsumer(({ targetURL }) => {
      const starting = first && targetURL === opened;
      first = false;
      if (!targetURL || starting) return;
      const { pathname: path, search } = new URL(targetURL);
      if (path === '/app' && search) go.current(path + search);
    });
  }, []);

  // The number on the app's icon is for what came while nobody was looking.
  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === 'visible') void navigator.clearAppBadge?.().catch(() => undefined);
    };
    seen();
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);

  useEffect(() => {
    const down = status === 'down';
    const back = () => void (down ? reload() : refresh());
    window.addEventListener('online', back);
    // Phones say they are online on Wi-Fi that has no internet, so keep trying as well.
    const timer = down ? window.setInterval(() => document.visibilityState === 'visible' && back(), 8000) : 0;
    return () => {
      window.removeEventListener('online', back);
      window.clearInterval(timer);
    };
  }, [status, reload]);

  const signedIn = status === 'in' ? me?.id : undefined;
  useEffect(() => {
    if (signedIn) void checkIn().catch(() => undefined);
  }, [signedIn]);

  // After a new version is published, the pages of the one before it are gone from the server.
  useEffect(() => {
    const gone = (event: Event) => {
      if (!navigator.onLine || Date.now() - Number(window.sessionStorage.getItem(RELOADED)) < 60_000) return;
      event.preventDefault();
      window.sessionStorage.setItem(RELOADED, String(Date.now()));
      window.location.reload();
    };
    window.addEventListener('vite:preloadError', gone);
    return () => window.removeEventListener('vite:preloadError', gone);
  }, []);

  return (
    <>
      <PageBoundary at={pathname}>
        <Outlet />
      </PageBoundary>
      <AnimatePresence>
        {newer && (
          <motion.div className="ob-newer" role="status" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={{ type: 'spring', stiffness: 420, damping: 32 }}>
            <Sparkles size={16} aria-hidden />
            <span>A new version of Onboad is ready</span>
            <button type="button" onClick={() => window.location.reload()}>Update</button>
            <button type="button" className="is-later" onClick={() => setNewer(false)}>Later</button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

/** Where the installed app starts, and where its shortcuts go: /app?go=work/tasks. */
export const OpenApp: React.FC = () => {
  const { me } = useSession();
  const { search } = useLocation();
  if (!me) return null;
  const home = homeFor(me, null, lastPath());
  const slug = home.match(/^\/o\/([^/?]+)/)?.[1];
  const wanted = new URLSearchParams(search).get('go') ?? '';
  const page = /^[a-z][a-z/-]*(\?[\w=&-]*)?$/.test(wanted) ? wanted : 'home';
  return <Navigate to={slug ? `/o/${slug}/${page}` : home} replace />;
};

export default AppHost;
