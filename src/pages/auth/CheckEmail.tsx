import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { Problem, useForm } from '../../components/ui/forms';
import { SAMPLE, call } from '../../lib/api/client';
import { AuthShell } from './AuthShell';

/** Sends the confirm link again, at most once a minute. */
export const SendAgain: React.FC<{ email: string }> = ({ email }) => {
  const form = useForm();
  const [left, setLeft] = useState(0);
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (left === 0) return;
    const timer = window.setTimeout(() => setLeft(left - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);
  const send = async () => {
    let message = '';
    const done = await form.submit(async () => {
      const answer = await call<object>('POST', '/auth/resend-confirmation', { email });
      message = answer.message;
      return answer;
    }, '');
    if (done === null) return;
    setSaid(message);
    setLeft(60);
  };
  return (
    <div className="auth-again">
      <Problem problem={form.problem} />
      {said && <p role="status">{said}</p>}
      <button type="button" className="btn-second" disabled={left > 0 || form.busy || !email} onClick={send}>{left > 0 ? `Send it again in ${left} seconds` : 'Send the link again'}</button>
    </div>
  );
};

const CheckEmail: React.FC<{ email: string; onBack: () => void }> = ({ email, onBack }) => (
  <AuthShell title="Check your email" lead={<>We sent a link to <strong>{email}</strong>. It lasts 24 hours.</>}>
    <div className="auth-form">
      <p className="auth-text"><MailCheck size={20} aria-hidden /> Open the link to confirm your address. If you do not see it, look in your spam folder.</p>
      {SAMPLE ? (
        <Link className="btn-submit" to="/verify-email?token=sample-link-instead-of-an-email">Sample site: open the link</Link>
      ) : (
        <SendAgain email={email} />
      )}
      <p className="auth-switch">Wrong address? <button type="button" className="auth-link" onClick={onBack}>Change it</button></p>
    </div>
  </AuthShell>
);

export default CheckEmail;
