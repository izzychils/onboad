import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, Plus } from 'lucide-react';
import { Problem, useForm } from '../../components/ui/forms';
import { Avatar } from '../../components/ui/kit';
import { useSession } from '../../context/SessionContext';
import { ROLE_LABEL } from '../../lib/access';
import { call } from '../../lib/api/client';
import { AuthShell, SubmitButton, TextField } from './AuthShell';

export const CreateCompany: React.FC = () => {
  const { me, reload, signOut } = useSession();
  const navigate = useNavigate();
  const form = useForm();
  const [name, setName] = useState('');
  const has = Boolean(me?.companies.length);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return form.refuse('Give the company a name.', 'name');
    const answer = await form.submit(() => call<{ slug: string }>('POST', '/orgs', { name: name.trim() }));
    if (!answer) return;
    await reload();
    navigate(`/o/${answer.slug}/home`, { replace: true });
  };
  return (
    <AuthShell title="Create a company" lead="You will be its owner. You can invite people straight after." back={has ? { to: '/choose-company', label: 'Your companies' } : undefined}>
      <form className="auth-form" onSubmit={submit} noValidate>
        <Problem problem={form.problem} />
        <TextField label="Company name" autoFocus autoComplete="organization" maxLength={120} placeholder="Northwind" value={name} onChange={setName} error={form.errorOf('name')} />
        <SubmitButton busy={form.busy} icon={Building2}>Create company</SubmitButton>
        {!has && <p className="auth-text">Waiting to join someone else&apos;s company? Ask them for an invitation, and open the link in that email.</p>}
        <p className="auth-switch">Signed in as {me?.email}. <button type="button" className="auth-link" onClick={() => void signOut()}>Sign out</button></p>
      </form>
    </AuthShell>
  );
};

export const ChooseCompany: React.FC = () => {
  const { me, signOut } = useSession();
  return (
    <AuthShell title="Choose a company" lead={`Welcome back, ${me?.name.split(' ')[0] ?? ''}.`}>
      <div className="auth-form">
        <ul className="auth-companies">
          {me?.companies.map((company) => (
            <li key={company.slug}>
              <Link to={`/o/${company.slug}/home`}>
                <Avatar name={company.name} title={false} />
                <span><strong>{company.name}</strong><small>{ROLE_LABEL[company.accessRole]}{company.needsSecondStepSetup ? ', set up two-factor first' : ''}</small></span>
                <ArrowRight size={17} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        {me?.companies.length === 0 && <p className="auth-text">You are not in a company yet.</p>}
        <Link className="btn-second" to="/create-company"><Plus size={16} aria-hidden /> Create another company</Link>
        <p className="auth-switch">Signed in as {me?.email}. <button type="button" className="auth-link" onClick={() => void signOut()}>Sign out</button></p>
      </div>
    </AuthShell>
  );
};
