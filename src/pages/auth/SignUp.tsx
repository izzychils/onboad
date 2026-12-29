import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { Problem, useForm } from '../../components/ui/forms';
import { call } from '../../lib/api/client';
import { AuthShell, EMAIL_PATTERN, PasswordField, SubmitButton, TextField, passwordProblem } from './AuthShell';
import CheckEmail from './CheckEmail';

const SignUp: React.FC = () => {
  const form = useForm();
  const [draft, setDraft] = useState({ name: '', email: '', company: '', password: '', again: '' });
  const [sent, setSent] = useState(false);
  const [waitingFor, setWaitingFor] = useState('');
  const set = (change: Partial<typeof draft>) => setDraft((prev) => ({ ...prev, ...change }));
  const email = draft.email.trim();

  const problems = {
    name: draft.name.trim() ? undefined : 'Your name is required',
    email: EMAIL_PATTERN.test(email) ? undefined : 'Enter a full email address',
    password: passwordProblem(draft.password),
    again: draft.again === draft.password ? undefined : 'The passwords are not the same',
  };
  // A field can only clear its own message by being fixed.
  const errorOf = (field: keyof typeof problems) => (sent ? problems[field] : undefined) ?? form.errorOf(field);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSent(true);
    if (Object.values(problems).some(Boolean)) return;
    const company = draft.company.trim();
    const answer = await form.submit(() => call<{ email: string }>('POST', '/auth/sign-up', { name: draft.name.trim(), email, password: draft.password, ...(company ? { company } : {}) }), '');
    if (!answer) return;
    set({ password: '', again: '' });
    setSent(false);
    setWaitingFor(answer.email);
  };

  if (waitingFor) return <CheckEmail email={waitingFor} onBack={() => setWaitingFor('')} />;

  return (
    <AuthShell title="Create your workspace" lead="It takes about a minute" sample="nothing leaves your browser, and no email is sent.">
      {/* noValidate: our own messages decide, not the browser tooltip */}
      <form className="auth-form" onSubmit={submit} noValidate>
        <Problem problem={form.problem} />
        {form.problem?.code === 'email_taken' && <Link className="btn-second" to={`/sign-in?email=${encodeURIComponent(email)}`}>Sign in instead</Link>}
        <div className="form-row">
          <TextField label="Full name" autoComplete="name" placeholder="Your name" maxLength={120} value={draft.name} onChange={(name) => set({ name })} error={errorOf('name')} />
          <TextField label="Work email" type="email" autoComplete="email" placeholder="you@company.com" value={draft.email} onChange={(value) => set({ email: value })} error={errorOf('email')} />
        </div>
        <TextField label="Company (optional)" autoComplete="organization" placeholder="Northwind" maxLength={120} value={draft.company} onChange={(company) => set({ company })} error={form.errorOf('company')} hint="Joining a company that already uses Onboad? Ask them for an invitation." />
        <div className="form-row">
          <PasswordField label="Password" autoComplete="new-password" placeholder="8 or more characters" value={draft.password} onChange={(password) => set({ password })} error={errorOf('password')} />
          <PasswordField label="Confirm password" autoComplete="new-password" placeholder="Type it again" value={draft.again} onChange={(again) => set({ again })} error={errorOf('again')} />
        </div>
        <SubmitButton busy={form.busy} icon={UserPlus}>Create account</SubmitButton>
        <p className="auth-switch">Already have an account? <Link to="/sign-in">Sign in instead</Link></p>
      </form>
    </AuthShell>
  );
};

export default SignUp;
