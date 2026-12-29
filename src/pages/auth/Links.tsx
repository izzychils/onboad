import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { KeyRound, Send, ShieldOff } from 'lucide-react';
import { Problem, useForm } from '../../components/ui/forms';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { ActionError, call, type Answer } from '../../lib/api/client';
import { AuthShell, EMAIL_PATTERN, PasswordField, SubmitButton, TextField, passwordProblem } from './AuthShell';
import { SendAgain } from './CheckEmail';

/* The pages that links in emails open. */

const TO_SIGN_IN = { to: '/sign-in', label: 'Back to sign in' };

export const ForgotPassword: React.FC = () => {
  const form = useForm();
  const [email, setEmail] = useState('');
  const [said, setSaid] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) return form.refuse('Enter a full email address.');
    await form.submit(async () => {
      const answer = await call<object>('POST', '/auth/forgot-password', { email: email.trim() });
      setSaid(answer.message);
      return answer;
    }, '');
  };
  return (
    <AuthShell title="Choose a new password" lead="Type your email and we will send you a link. It lasts 30 minutes." back={TO_SIGN_IN}>
      <form className="auth-form" onSubmit={submit} noValidate>
        <Problem problem={form.problem} />
        {said ? (
          <p className="auth-text" role="status">{said}</p>
        ) : (
          <>
            <TextField label="Email address" type="email" autoComplete="email" autoFocus placeholder="you@example.com" value={email} onChange={setEmail} />
            <SubmitButton busy={form.busy} icon={Send}>Send the link</SubmitButton>
          </>
        )}
      </form>
    </AuthShell>
  );
};

// React runs effects twice in development. A link works once, so both runs
// have to share the one call.
const opened = new Map<string, Promise<Answer<{ company: string | null }>>>();
const confirmOnce = (token: string) => {
  let work = opened.get(token);
  if (!work) {
    work = call<{ company: string | null }>('POST', '/auth/verify-email', { token });
    opened.set(token, work);
    // A dropped connection may be tried again. A used link may not.
    work.catch((reason) => (reason instanceof ActionError && reason.status === 0 ? opened.delete(token) : undefined));
  }
  return work;
};

export const VerifyEmail: React.FC = () => {
  const token = useSearchParams()[0].get('token') ?? '';
  const { reload } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [problem, setProblem] = useState<ActionError | null>(null);
  const [email, setEmail] = useState('');

  useEffect(() => {
    let left = false;
    if (!token) {
      setProblem(new ActionError('This link is not complete. Open it again from your email.', 400, 'link_expired'));
      return;
    }
    confirmOnce(token).then(
      async ({ data, message }) => {
        if (left) return;
        await reload();
        toast(message);
        navigate(data.company ? `/o/${data.company}/home` : '/create-company', { replace: true });
      },
      (reason) => {
        if (!left) setProblem(reason instanceof ActionError ? reason : new ActionError('We could not confirm your email. Please try again.', 500, 'server_error'));
      }
    );
    return () => {
      left = true;
    };
  }, [token, reload, navigate, toast]);

  return (
    <AuthShell title={problem ? 'This link did not work' : 'Confirming your email'} lead={problem ? undefined : 'One moment, please.'} back={TO_SIGN_IN}>
      {problem && (
        <div className="auth-form">
          <Problem problem={problem} />
          <TextField label="Your email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={setEmail} />
          <SendAgain email={EMAIL_PATTERN.test(email.trim()) ? email.trim() : ''} />
        </div>
      )}
    </AuthShell>
  );
};

export const ResetPassword: React.FC = () => {
  const token = useSearchParams()[0].get('token') ?? '';
  const form = useForm();
  const navigate = useNavigate();
  const { reload } = useSession();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [sent, setSent] = useState(false);
  const wrong = passwordProblem(password);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSent(true);
    if (wrong || again !== password) return;
    if (!(await form.submit(() => call<object>('POST', '/auth/reset-password', { token, password })))) return;
    // Every device is signed out by this, also the one in hand.
    await reload();
    navigate('/sign-in', { replace: true });
  };
  return (
    <AuthShell title="Choose a new password" lead="You will be signed out everywhere else." back={TO_SIGN_IN}>
      <form className="auth-form" onSubmit={submit} noValidate>
        <Problem problem={form.problem} />
        {form.problem?.code === 'link_expired' && <Link className="btn-second" to="/forgot-password">Ask for a new link</Link>}
        <PasswordField label="New password" autoComplete="new-password" placeholder="8 or more characters" value={password} onChange={setPassword} error={(sent ? wrong : undefined) ?? form.errorOf('password')} />
        <PasswordField label="New password again" autoComplete="new-password" value={again} onChange={setAgain} error={sent && again !== password ? 'The passwords are not the same' : undefined} />
        <SubmitButton busy={form.busy} icon={KeyRound}>Save my password</SubmitButton>
      </form>
    </AuthShell>
  );
};

export const RecoverSecondStep: React.FC = () => {
  const token = useSearchParams()[0].get('token') ?? '';
  const form = useForm();
  const navigate = useNavigate();
  const { reload } = useSession();
  const [password, setPassword] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password) return form.refuse('Type your password.');
    if (!(await form.submit(() => call<object>('POST', '/auth/recover-second-step', { token, password })))) return;
    await reload();
    navigate('/sign-in', { replace: true });
  };
  return (
    <AuthShell title="Lost your phone?" lead="Type your password to turn off the code from your old phone. You can set it up again on the new one." back={TO_SIGN_IN}>
      <form className="auth-form" onSubmit={submit} noValidate>
        <Problem problem={form.problem} />
        {form.problem?.code === 'link_expired' && <p className="auth-text">Ask an owner of your company to send a new link.</p>}
        <PasswordField label="Password" autoComplete="current-password" autoFocus value={password} onChange={setPassword} error={form.errorOf('password')} />
        <SubmitButton busy={form.busy} icon={ShieldOff}>Turn off the old phone</SubmitButton>
      </form>
    </AuthShell>
  );
};
