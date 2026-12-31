import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { RotateCw } from 'lucide-react';
import { ActionError, onAuthProblem, send } from '../lib/api/client';
import { forget } from '../lib/api/query';
import { leaveDevice } from '../lib/push';
import type { Me } from '../types/api';

/* Who is signed in. The cookie itself cannot be read here, so the only way to
   know is to ask the backend, which happens once when the app opens. */

type Status = 'loading' | 'out' | 'half' | 'in' | 'down';

interface SessionValue {
  status: Status;
  me: Me | null;
  problem: ActionError | null;
  /** Asks again who is signed in, after anything that may have changed it. */
  reload: () => Promise<Me | null>;
  /** Ends this session. With `stay`, the page stays open, for someone changing account. */
  signOut: (stay?: boolean) => Promise<void>;
}

const SessionContext = createContext<SessionValue | undefined>(undefined);

export const SessionProvider: React.FC = () => {
  const [state, setState] = useState<{ status: Status; me: Me | null; problem: ActionError | null }>({ status: 'loading', me: null, problem: null });
  const navigate = useNavigate();

  const reload = useCallback(async () => {
    try {
      const me = await send<Me>('GET', '/me');
      setState({ status: 'in', me, problem: null });
      return me;
    } catch (reason) {
      const problem = reason instanceof ActionError ? reason : new ActionError('We could not open your account. Please try again.', 500, 'server_error');
      if (!(reason instanceof ActionError)) console.error(reason);
      const status = problem.code === 'not_signed_in' ? 'out' : problem.code === 'second_step_needed' ? 'half' : 'down';
      setState((prev) => ({ status, me: status === 'down' ? prev.me : null, problem }));
      return null;
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Any call can find out that the session has ended.
  useEffect(
    () =>
      onAuthProblem((code) => {
        if (code === 'second_step_setup_needed') navigate('/account/security?setup=1');
        else {
          forget();
          setState({ status: code === 'not_signed_in' ? 'out' : 'half', me: null, problem: null });
        }
      }),
    [navigate]
  );

  const signOut = useCallback(async (stay = false) => {
    // A lost connection must not keep someone signed in on screen.
    await Promise.all([send('POST', '/auth/sign-out').catch(() => undefined), leaveDevice()]);
    forget();
    setState({ status: 'out', me: null, problem: null });
    if (!stay) navigate('/sign-in', { replace: true });
  }, [navigate]);

  const value = useMemo<SessionValue>(() => ({ ...state, reload, signOut }), [state, reload, signOut]);
  return (
    <SessionContext.Provider value={value}>
      <Outlet />
    </SessionContext.Provider>
  );
};

export const useSession = (): SessionValue => {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
};

/** Only addresses inside the app, so a link cannot send people to another site after signing in. */
export const safeNext = (next: string | null): string | null =>
  next && /^\/(o\/|account\/|invite\?|create-company|choose-company|app(\?|$))/.test(next) && !next.includes('\\') ? next : null;

/** Where to go once signed in: the page they were on, or their company. */
export const homeFor = (me: Me, next: string | null = null, last = ''): string => {
  const wanted = safeNext(next) ?? safeNext(last);
  const slug = wanted?.match(/^\/o\/([^/?]+)/)?.[1];
  if (wanted && (!slug || me.companies.some((c) => c.slug === slug))) return wanted;
  if (me.companies.length === 0) return '/create-company';
  return me.companies.length === 1 ? `/o/${me.companies[0].slug}/home` : '/choose-company';
};

const Splash: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <div className="session-splash" aria-busy={!children}>
    <img src="/logo.jpg" alt="Onboad" />
    {children ?? <span role="status">Opening Onboad</span>}
  </div>
);

/** Everything behind it needs a full session. */
export const RequireSession: React.FC = () => {
  const { status, problem, reload } = useSession();
  const { pathname, search } = useLocation();
  const next = encodeURIComponent(pathname + search);
  if (status === 'loading') return <Splash />;
  if (status === 'out') return <Navigate to={`/sign-in?next=${next}`} replace />;
  if (status === 'half') return <Navigate to={`/sign-in/code?next=${next}`} replace />;
  if (status === 'down') {
    return (
      <Splash>
        <p role="alert">{problem?.message}</p>
        {problem?.data.requestId && <small>Reference {problem.data.requestId}</small>}
        <button type="button" onClick={() => void reload()}>
          <RotateCw size={16} aria-hidden /> Try again
        </button>
      </Splash>
    );
  }
  return <Outlet />;
};
