import React from 'react';
import { Link } from 'react-router-dom';
import { BellRing } from 'lucide-react';
import { call } from '../../lib/api/client';
import { DEVICE } from '../../lib/pwa';
import { sendTest, turnOff, turnOn, usePush, type PushState, type TopicId } from '../../lib/push';
import { useAct } from '../ui/forms';
import { Badge, Button, Panel, Toggle } from '../ui/kit';
import { GetAppRow } from './GetApp';

const TOPICS: Record<TopicId, [label: string, detail: string]> = {
  approvals: ['Approvals', 'Something needs your yes or no, or yours was decided'],
  tasks: ['Tasks', 'Work given to you, comments and reviews'],
  messages: ['Messages and mentions', 'Someone mentions you or shares a message with your team'],
  support: ['Support cases', 'A case is opened for you or passed to you'],
  reminders: ['Reminders and rules', 'A date is close, or a rule found something'],
};

const SAYS: Partial<Record<PushState, string>> = {
  soon: 'Coming soon. You will hear about approvals, tasks and mentions here, even when Onboad is closed.',
  no: 'This browser cannot show notifications from Onboad. Chrome, Edge, Firefox and Safari can.',
  'app-first': 'On an iPhone or iPad, get the app first. Then open it from your home screen and turn notifications on there.',
  blocked: 'Notifications from Onboad are blocked in this browser. Allow them in the browser\'s settings for this site, then come back here.',
  problem: 'We could not check this just now. Please open this page again in a moment.',
  off: `Hear about what needs you on this ${DEVICE}, even when Onboad is closed.`,
  on: `This ${DEVICE} shows them even when Onboad is closed. Signing out stops them.`,
};

/** The app and its notifications, together on the account page. */
export const DevicePanel: React.FC = () => {
  const { state, settings } = usePush();
  const { act, busy } = useAct();
  const change = (id: TopicId, on: boolean) => void act(() => call('PATCH', '/me/push', { topics: { [id]: on } }), '');
  return (
    <Panel title={`On this ${DEVICE}`} note="The app and its notifications">
      <GetAppRow />
      <div className="ob-switch ob-device-push">
        <span>
          Notifications
          <small>{SAYS[state] ?? 'Checking this device'}</small>
        </span>
        {state === 'soon' && <Badge>Soon</Badge>}
        {(state === 'on' || state === 'off') && settings && (
          <Toggle label={`Notifications on this ${DEVICE}`} checked={state === 'on'} disabled={busy} onChange={(on) => void act(() => (on ? turnOn(settings.publicKey) : turnOff()))} />
        )}
      </div>
      {state === 'on' && settings && (
        <>
          <ul className="ob-topics" aria-label="What to hear about, on every device">
            {settings.topics.filter((topic) => topic.id in TOPICS).map((topic) => (
              <li key={topic.id} className="ob-switch">
                <span>{TOPICS[topic.id][0]}<small>{TOPICS[topic.id][1]}</small></span>
                <Toggle label={TOPICS[topic.id][0]} checked={topic.on} disabled={busy} onChange={(on) => change(topic.id, on)} />
              </li>
            ))}
          </ul>
          <p className="ob-panel-action"><Button icon={BellRing} disabled={busy} onClick={() => void act(sendTest)}>Send a test</Button></p>
        </>
      )}
    </Panel>
  );
};

/** One line under the alerts in the bell, while this device is still quiet. */
export const PushOffer: React.FC = () => {
  const { state, settings } = usePush();
  const { act, busy } = useAct();
  if (state === 'app-first') return <p className="ob-push-offer"><BellRing size={16} aria-hidden /><span>Get these on your phone too</span><Link className="ob-link" to="/account/security">See how</Link></p>;
  if (state !== 'off' || !settings) return null;
  return (
    <p className="ob-push-offer">
      <BellRing size={16} aria-hidden />
      <span>Get these when Onboad is closed</span>
      <button type="button" className="ob-link" disabled={busy} onClick={() => void act(() => turnOn(settings.publicKey))}>Turn on</button>
    </p>
  );
};
