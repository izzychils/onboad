import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MotionConfig, motion } from 'framer-motion';
import { ArrowLeft, Copy, Download, KeyRound, LogOut, Monitor, ShieldCheck } from 'lucide-react';
import { DevicePanel } from '../../components/shell/DeviceNotifications';
import { FormDialog, Problem, Waiting, useAct, useForm } from '../../components/ui/forms';
import { Badge, Button, Field, Input, Notice, Panel, Row, RowList, stagger } from '../../components/ui/kit';
import { homeFor, useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { lastPath } from '../../context/WorkspaceContext';
import { call } from '../../lib/api/client';
import { useApi } from '../../lib/api/query';
import { dateTime, download } from '../../lib/format';
import type { Device, SecondStepSetup } from '../../types/api';
import { passwordProblem } from './AuthShell';

const ChangePassword: React.FC = () => {
  const form = useForm();
  const blank = { currentPassword: '', newPassword: '', again: '' };
  const [draft, setDraft] = useState(blank);
  const [sent, setSent] = useState(false);
  const set = (change: Partial<typeof blank>) => setDraft((prev) => ({ ...prev, ...change }));
  const wrong = passwordProblem(draft.newPassword);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSent(true);
    if (!draft.currentPassword || wrong || draft.again !== draft.newPassword) return;
    const done = await form.submit(() => call<object>('PUT', '/me/password', { currentPassword: draft.currentPassword, newPassword: draft.newPassword }));
    if (!done) return;
    setDraft(blank);
    setSent(false);
  };
  return (
    <Panel title="Password" note="Changing it signs out your other devices">
      <form onSubmit={submit} noValidate>
        <Problem problem={form.problem} />
        <div className="ob-form">
          <Field label="Current password" wide error={(sent && !draft.currentPassword ? 'Type the password you have now' : undefined) ?? (form.problem?.code === 'wrong_password' ? form.problem.message : undefined)}>
            <Input type="password" autoComplete="current-password" value={draft.currentPassword} onChange={(e) => set({ currentPassword: e.target.value })} />
          </Field>
          <Field label="New password" hint="8 characters or more" error={(sent ? wrong : undefined) ?? form.errorOf('newPassword')}>
            <Input type="password" autoComplete="new-password" value={draft.newPassword} onChange={(e) => set({ newPassword: e.target.value })} />
          </Field>
          <Field label="New password again" error={sent && draft.again !== draft.newPassword ? 'The passwords are not the same' : undefined}>
            <Input type="password" autoComplete="new-password" value={draft.again} onChange={(e) => set({ again: e.target.value })} />
          </Field>
        </div>
        <p className="ob-panel-action"><Button type="submit" tone="ink" icon={KeyRound} disabled={form.busy}>Change password</Button></p>
      </form>
    </Panel>
  );
};

/* The QR code, the key and the link can make this person's codes, so they only
   ever live in the memory of this one open form. */
type Step = { at: 'password' } | { at: 'scan'; setup: SecondStepSetup } | { at: 'codes'; codes: string[] };

const TurnOn: React.FC<{ onDone: () => void; onCancel: () => void }> = ({ onDone, onCancel }) => {
  const form = useForm();
  const toast = useToast();
  const [step, setStep] = useState<Step>({ at: 'password' });
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(false);

  const start = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text) return form.refuse('Type your password.');
    const setup = await form.submit(() => call<SecondStepSetup>('POST', '/me/second-step', { password: text }), '');
    if (!setup) return;
    setText('');
    setStep({ at: 'scan', setup });
  };
  const confirm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (text.trim().length < 6) return form.refuse('Type the 6 digits from the app.');
    const answer = await form.submit(() => call<{ recoveryCodes: string[] }>('POST', '/me/second-step/confirm', { code: text.trim() }), '');
    setText('');
    if (answer) setStep({ at: 'codes', codes: answer.recoveryCodes });
  };

  if (step.at === 'codes') {
    const list = step.codes.join('\n');
    return (
      <div className="ob-setup">
        <Notice tone="good">Two-factor is on. Save these ten codes now, because they cannot be shown again. If you lose your phone, each one lets you in once.</Notice>
        <ol className="ob-codes">{step.codes.map((code) => <li key={code}><code>{code}</code></li>)}</ol>
        <div className="ob-actions">
          <Button icon={Copy} onClick={() => void navigator.clipboard.writeText(list).then(() => toast('Codes copied'), () => toast('Your browser did not allow copying. Download them instead.', 'problem'))}>Copy</Button>
          <Button icon={Download} onClick={() => download('onboad-recovery-codes.txt', `Onboad recovery codes. Each works once.\n\n${list}\n`, 'text/plain')}>Download</Button>
        </div>
        <label className="ob-check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I have saved them</label>
        <Button tone="ink" disabled={!saved} onClick={onDone}>Done</Button>
      </div>
    );
  }
  if (step.at === 'scan') {
    return (
      <form className="ob-setup" onSubmit={confirm} noValidate>
        <div className="ob-scan">
          <img src={step.setup.qrCode} width={220} height={220} alt="QR code for your authenticator app" />
          <ol>
            <li>Open Google Authenticator on your phone.</li>
            <li>Press the plus sign.</li>
            <li>Choose &quot;Scan a QR code&quot;.</li>
            <li>Point the camera at this picture.</li>
          </ol>
        </div>
        <a className="ob-btn is-glass is-md ob-only-phone" href={step.setup.setupLink}>Open my authenticator app</a>
        <details className="ob-details">
          <summary>Can&apos;t scan it? Type this key</summary>
          <code>{step.setup.secret}</code>
        </details>
        <Problem problem={form.problem} />
        {form.problem?.code === 'wrong_code' && <p className="ob-muted">If it keeps happening, set the clock on your phone to automatic.</p>}
        <Field label="The 6 digits the app shows now">
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={24} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <div className="ob-actions">
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" tone="ink" icon={ShieldCheck} disabled={form.busy}>Turn it on</Button>
        </div>
      </form>
    );
  }
  return (
    <form className="ob-setup" onSubmit={start} noValidate>
      <p className="ob-muted">You need your phone and an app such as Google Authenticator, Microsoft Authenticator or Authy. First, type your password so we know it is you.</p>
      <Problem problem={form.problem} />
      <Field label="Password"><Input type="password" autoComplete="current-password" autoFocus value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <div className="ob-actions">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" tone="ink" disabled={form.busy}>Continue</Button>
      </div>
    </form>
  );
};

const TwoFactor: React.FC = () => {
  const { me, reload } = useSession();
  const [params, setParams] = useSearchParams();
  const form = useForm();
  const [setting, setSetting] = useState(params.get('setup') === '1' && !me?.secondStepOn);
  const [leaving, setLeaving] = useState(false);
  const [password, setPassword] = useState('');
  useEffect(() => { if (leaving) setPassword(''); }, [leaving]);
  if (!me) return null;
  const must = me.companies.filter((c) => c.needsSecondStepSetup);
  const stop = () => {
    setSetting(false);
    setParams({}, { replace: true });
  };
  const turnOff = async () => {
    if (!password) return form.refuse('Type your password.');
    if (!(await form.submit(() => call<object>('POST', '/me/second-step/turn-off', { password })))) return;
    setLeaving(false);
    await reload();
  };
  return (
    <Panel
      title="Two-factor sign-in"
      note="A code from your phone as well as your password"
      action={<Badge tone={me.secondStepOn ? 'good' : 'neutral'}>{me.secondStepOn ? 'On' : 'Off'}</Badge>}
    >
      {must.length > 0 && !me.secondStepOn && <Notice tone="warn">{must.map((c) => c.name).join(' and ')} needs this for your role. Set it up to open the company.</Notice>}
      {setting ? (
        <TurnOn onCancel={stop} onDone={() => { stop(); void reload(); }} />
      ) : (
        <>
          <p className="ob-muted">{me.secondStepOn ? 'Someone who steals your password still cannot get in. New phone? Turn this off, then on again with the new one.' : 'Someone who steals your password still could not get in. It protects all your companies.'}</p>
          <p className="ob-panel-action">{me.secondStepOn ? <Button onClick={() => setLeaving(true)}>Turn it off</Button> : <Button tone="ink" icon={ShieldCheck} onClick={() => setSetting(true)}>Turn it on</Button>}</p>
        </>
      )}
      <FormDialog open={leaving} onClose={() => setLeaving(false)} title="Turn off two-factor sign-in?" note="Your account will be protected by your password alone. Your recovery codes stop working and your other devices are signed out." save="Turn it off" danger form={form} onSave={turnOff}>
        <Field label="Password"><Input type="password" autoComplete="current-password" data-autofocus value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      </FormDialog>
    </Panel>
  );
};

const Devices: React.FC = () => {
  const devices = useApi<Device[]>('/me/sessions');
  const { act, busy } = useAct();
  return (
    <Panel title="Where you are signed in" note="Sign out any device you do not know, then change your password">
      <Waiting of={devices} rows={2}>
        <RowList label="Devices">
          {devices.data?.map((d) => (
            <Row
              key={d.id}
              lead={<Monitor size={18} aria-hidden />}
              title={d.device}
              detail={`Signed in ${dateTime(d.signedInAt)}, last used ${dateTime(d.lastSeenAt)}`}
              end={d.current ? <Badge tone="good">This device</Badge> : <Button size="sm" disabled={busy} onClick={() => void act(() => call<object>('DELETE', `/me/sessions/${d.id}`))}>Sign out</Button>}
            />
          ))}
        </RowList>
      </Waiting>
    </Panel>
  );
};

const Security: React.FC = () => {
  const { me, signOut } = useSession();
  useEffect(() => { document.title = 'Account and security | Onboad'; }, []);
  if (!me) return null;
  return (
    <MotionConfig reducedMotion="user">
      <div className="account-page">
        <header>
          <Link to={homeFor(me, null, lastPath())}><ArrowLeft size={17} aria-hidden /> Back to your workspace</Link>
          <img src="/logo.jpg" alt="Onboad" />
        </header>
        <motion.main variants={stagger} initial="hidden" animate="show">
          <div className="account-head">
            <div>
              <h1>Account and security</h1>
              <p>{me.name}, {me.email}</p>
            </div>
            <Button icon={LogOut} onClick={() => void signOut()}>Sign out</Button>
          </div>
          <TwoFactor />
          <ChangePassword />
          <DevicePanel />
          <Devices />
        </motion.main>
      </div>
    </MotionConfig>
  );
};

export default Security;
