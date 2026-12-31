import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound } from 'lucide-react';
import { SAMPLE } from '../../lib/api/client';
import { inApp } from '../../lib/pwa';
import '../Auth.css';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const POINTS = ['Your work, people and money in one place', 'Payments need a second person above your limit', 'Every report comes from the same books', 'Free for 14 days, no card needed'];

/** The two panels every page before the workspace shares. */
export const AuthShell: React.FC<{
  title: string;
  lead?: React.ReactNode;
  back?: { to: string; label: string };
  children: React.ReactNode;
  /** What to do on the sample site, where no real account or email exists. */
  sample?: React.ReactNode;
}> = ({ title, lead, back = { to: '/', label: 'Back to home' }, children, sample }) => {
  React.useEffect(() => {
    document.title = `${title} | Onboad`;
  }, [title]);
  return (
    <div className="auth-page">
      <div className="auth-container">
        <aside className="auth-brand-panel">
          <div className="auth-brand-content">
            <Link to="/" className="auth-brand-logo">
              <img src="/logo.jpg" alt="Onboad Logo" className="auth-logo-image" />
              <span className="auth-logo-text">Onboad</span>
            </Link>
            <div className="auth-brand-info">
              <h2>Run your company from one calm workspace</h2>
              <p>Tasks, goals, customers, invoices and the books, with clear owners and one set of figures.</p>
              <ul className="auth-feature-list">{POINTS.map((point) => <li key={point}>✓ {point}</li>)}</ul>
            </div>
            <p className="auth-brand-footer">People, work and money, together</p>
          </div>
        </aside>
        <main className="auth-form-panel">
          <div className="auth-form-wrapper">
            {!(back.to === '/' && inApp()) && (
              <Link to={back.to} className="auth-back-link">
                <ArrowLeft size={18} />
                {back.label}
              </Link>
            )}
            <div className="auth-form-header">
              <h1>{title}</h1>
              {lead && <p>{lead}</p>}
            </div>
            {children}
            {SAMPLE && sample && (
              <div className="demo-notice">
                <KeyRound size={16} aria-hidden />
                <p><strong>Sample site:</strong> {sample}</p>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: React.ReactNode;
};

export const TextField: React.FC<InputProps> = ({ label, value, onChange, error, hint, ...rest }) => {
  const id = useId();
  return (
    <div className="form-group">
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} className={error ? 'error' : ''} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-note` : undefined} {...rest} />
      {(error || hint) && <span id={`${id}-note`} className={error ? 'error-message' : 'hint-message'} role={error ? 'alert' : undefined}>{error ?? hint}</span>}
    </div>
  );
};

export const PasswordField: React.FC<InputProps> = ({ label, value, onChange, error, hint, ...rest }) => {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="form-group">
      <label htmlFor={id}>{label}</label>
      <div className="password-input-wrapper">
        <input id={id} type={visible ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} className={error ? 'error' : ''} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-note` : undefined} {...rest} />
        <button type="button" className="password-toggle" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {(error || hint) && <span id={`${id}-note`} className={error ? 'error-message' : 'hint-message'} role={error ? 'alert' : undefined}>{error ?? hint}</span>}
    </div>
  );
};

/** 8 to 128 characters. Whether it is too easy to guess is for the backend to say. */
export const passwordProblem = (password: string): string | undefined => {
  if (!password) return 'Choose a password';
  if (password.length < 8) return 'Use at least 8 characters';
  return password.length > 128 ? 'Use at most 128 characters' : undefined;
};

export const SubmitButton: React.FC<{ busy?: boolean; disabled?: boolean; icon?: React.ElementType; children: React.ReactNode }> = ({ busy, disabled, icon: Icon, children }) => (
  <button type="submit" className="btn-submit" disabled={busy || disabled} aria-busy={busy}>
    {busy ? 'One moment' : children}
    {Icon && !busy && <Icon size={18} aria-hidden />}
  </button>
);
