import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { Problem, Waiting, useForm } from '../../components/ui/forms';
import { useSession } from '../../context/SessionContext';
import { call } from '../../lib/api/client';
import { useApi } from '../../lib/api/query';
import type { Invite as InviteAnswer } from '../../types/api';
import { AuthShell, PasswordField, SubmitButton, TextField, passwordProblem } from './AuthShell';

const Invite: React.FC = () => {
  const token = useSearchParams()[0].get('token') ?? '';
  const invite = useApi<InviteAnswer>(token ? `/invites/${encodeURIComponent(token)}` : null);
  const { status, me, reload, signOut } = useSession();
  const navigate = useNavigate();
  const form = useForm();
  const [name, setName] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const data = invite.data;

  if (!data) {
    return (
      <AuthShell title="Your invitation">
        {token ? <Waiting of={invite} rows={2} /> : <p className="auth-text">This link is not complete. Open it again from your email.</p>}
        {invite.error && <p className="auth-text">Ask the person who invited you to send it again.</p>}
      </AuthShell>
    );
  }

  const signedIn = status === 'in' && me;
  const someoneElse = (signedIn && me.email.toLowerCase() !== data.email.toLowerCase()) || form.problem?.code === 'wrong_account';
  const mustSignIn = (data.hasAccount && !signedIn) || form.problem?.code === 'sign_in_first';
  const wrong = passwordProblem(password);

  const accept = async (event: React.FormEvent) => {
    event.preventDefault();
    setSent(true);
    const fresh = !data.hasAccount;
    if (fresh && wrong) return;
    const answer = await form.submit(() => call<{ company: string }>('POST', `/invites/${encodeURIComponent(token)}/accept`, fresh ? { password, name: (name ?? data.name).trim() } : {}));
    if (!answer) return;
    await reload();
    navigate(`/o/${answer.company}/home`, { replace: true });
  };

  return (
    <AuthShell title={`Join ${data.company}`} lead={<>{data.invitedBy} invites you to {data.company} as {data.role}{data.title ? `, ${data.title}` : ''}.</>}>
      {someoneElse ? (
        <div className="auth-form">
          <p className="auth-text">This invitation is for <strong>{data.email}</strong>{me && <>, and you are signed in as <strong>{me.email}</strong></>}.</p>
          <button type="button" className="btn-submit" onClick={() => { form.clear(); void signOut(true); }}>Sign out and continue</button>
        </div>
      ) : mustSignIn ? (
        <div className="auth-form">
          <p className="auth-text">You already have an account. Sign in as <strong>{data.email}</strong> and you will come back here.</p>
          <Link className="btn-submit" to={`/sign-in?email=${encodeURIComponent(data.email)}&next=${encodeURIComponent(`/invite?token=${token}`)}`}>Sign in to join</Link>
        </div>
      ) : (
        <form className="auth-form" onSubmit={accept} noValidate>
          <Problem problem={form.problem} />
          {!data.hasAccount && (
            <>
              <TextField label="Your name" autoComplete="name" maxLength={120} value={name ?? data.name} onChange={setName} error={form.errorOf('name')} />
              <PasswordField label="Choose a password" autoComplete="new-password" placeholder="8 or more characters" value={password} onChange={setPassword} error={(sent ? wrong : undefined) ?? form.errorOf('password')} />
            </>
          )}
          <SubmitButton busy={form.busy} icon={UserPlus}>{`Join ${data.company}`}</SubmitButton>
        </form>
      )}
    </AuthShell>
  );
};

export default Invite;
