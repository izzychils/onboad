import React, { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { useSession, homeFor, safeNext } from '../../context/SessionContext';
import { lastPath } from '../../context/WorkspaceContext';
import { Problem, useForm } from '../../components/ui/forms';
import { SAMPLE, call } from '../../lib/api/client';
import { inApp } from '../../lib/pwa';
import { AuthShell, PasswordField, SubmitButton, TextField } from './AuthShell';
import { SendAgain } from './CheckEmail';

const SignIn: React.FC = () => {
  const { status, me, reload } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const form = useForm();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [password, setPassword] = useState('');
  // The app is on someone's own device, and its notifications stop when the session does.
  const [remember, setRemember] = useState(inApp);
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);

  // The sample site is always open, so there the form shows until it is used.
  if (status === 'in' && me && (done || !SAMPLE)) return <Navigate to={homeFor(me, next, lastPath())} replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSent(true);
    if (!email.trim() || !password) return;
    const answer = await form.submit(() => call<{ secondStepNeeded: boolean }>('POST', '/auth/sign-in', { email: email.trim(), password, remember }), '');
    if (!answer) return;
    setPassword('');
    const query = safeNext(next) ? `?next=${encodeURIComponent(next ?? '')}` : '';
    if (answer.secondStepNeeded) {
      await reload();
      navigate(`/sign-in/code${query}`);
      return;
    }
    setDone(true);
    await reload();
  };

  return (
    <AuthShell title="Welcome back" lead="Sign in to your account to continue" sample="Use any email and password to look around the example companies.">
      <form className="auth-form" onSubmit={submit} noValidate>
        <Problem problem={form.problem} />
        {form.problem?.code === 'email_not_confirmed' && <SendAgain email={email.trim()} />}
        <TextField label="Email address" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={setEmail} error={sent && !email.trim() ? 'Enter your email' : undefined} />
        <PasswordField label="Password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={setPassword} error={sent && !password ? 'Enter your password' : undefined} />
        <div className="form-footer">
          <label className="checkbox-label">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>Keep me signed in for 30 days</span>
          </label>
          <Link to="/forgot-password" className="forgot-link">Forgot password?</Link>
        </div>
        <SubmitButton busy={form.busy} icon={LogIn}>Sign in</SubmitButton>
        <p className="auth-switch">Don&apos;t have an account? <Link to="/sign-up">Create a workspace</Link></p>
      </form>
    </AuthShell>
  );
};

export default SignIn;
