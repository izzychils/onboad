import React, { useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Problem, useForm } from '../../components/ui/forms';
import { homeFor, useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { lastPath } from '../../context/WorkspaceContext';
import { call } from '../../lib/api/client';
import { plural } from '../../lib/format';
import { AuthShell, SubmitButton, TextField } from './AuthShell';

/** After the password: 6 digits from the phone, or one of the saved recovery codes. */
const SecondStep: React.FC = () => {
  const { status, me, reload } = useSession();
  const toast = useToast();
  const [params] = useSearchParams();
  const form = useForm();
  const box = useRef<HTMLFormElement>(null);
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const next = params.get('next');

  if (status === 'in' && me) return <Navigate to={homeFor(me, next, lastPath())} replace />;
  if (status === 'out') return <Navigate to={`/sign-in${next ? `?next=${encodeURIComponent(next)}` : ''}`} replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (code.trim().length < 6) return form.refuse(recovery ? 'Type one of your recovery codes.' : 'Type the 6 digits from your app.');
    const answer = await form.submit(() => call<{ recoveryCodesLeft: number }>('POST', '/auth/second-step', { code: code.trim() }), '');
    setCode('');
    if (!answer) return box.current?.querySelector('input')?.focus();
    if (answer.recoveryCodesLeft <= 3) toast(`You have ${plural(answer.recoveryCodesLeft, 'recovery code')} left. Turn two-factor off and on again to get new ones.`, 'problem');
    await reload();
  };

  return (
    <AuthShell
      title={recovery ? 'Use a recovery code' : 'Enter your 6-digit code'}
      lead={recovery ? 'Type one of the ten codes you saved. Each one works once.' : 'Open your authenticator app and type the code for Onboad.'}
      back={{ to: '/sign-in', label: 'Back to your password' }}
    >
      <form ref={box} className="auth-form" onSubmit={submit} noValidate>
        <Problem problem={form.problem} />
        <TextField key={String(recovery)} label={recovery ? 'Recovery code' : 'Code'} inputMode={recovery ? 'text' : 'numeric'} autoComplete="one-time-code" maxLength={24} autoFocus placeholder={recovery ? 'ABCD-EFGH-IJKL-MNOP' : '123456'} value={code} onChange={setCode} />
        <SubmitButton busy={form.busy} icon={ShieldCheck}>Continue</SubmitButton>
        <button type="button" className="auth-link" onClick={() => { setRecovery(!recovery); setCode(''); form.clear(); }}>{recovery ? 'Use the code from your app' : 'Use a recovery code instead'}</button>
        <p className="auth-text">Lost your phone and your codes? Ask an owner of your company to help. They can send you a link from your page in People.</p>
        <p className="auth-switch"><Link to="/sign-in">Sign in as someone else</Link></p>
      </form>
    </AuthShell>
  );
};

export default SecondStep;
