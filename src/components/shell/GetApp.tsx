import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDownToLine, Check, PlusSquare, Share } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { DEVICE, install, useInstallWay, type InstallWay } from '../../lib/pwa';
import { Button } from '../ui/kit';
import { Modal } from '../ui/overlay';

/** What to press in a browser that does not let a page ask for itself. */
const STEPS: Record<Exclude<InstallWay, 'installed' | 'now'>, React.ReactNode[]> = {
  iphone: [
    <>Press <strong>Share</strong> <Share size={15} aria-hidden /> in your browser.</>,
    <>Scroll down and press <strong>Add to Home Screen</strong> <PlusSquare size={15} aria-hidden />.</>,
    <>Press <strong>Add</strong>. Then open Onboad from your home screen and sign in there once.</>,
  ],
  mac: [
    <>In the menu at the top of the screen, press <strong>File</strong>.</>,
    <>Press <strong>Add to Dock</strong>, then <strong>Add</strong>.</>,
    <>Open Onboad from your Dock and sign in there once.</>,
  ],
  android: [
    <>Open your browser&apos;s menu.</>,
    <>Press <strong>Install app</strong> or <strong>Add to Home screen</strong>.</>,
    <>Open Onboad from your home screen.</>,
  ],
  computer: [
    <>Look for the install icon <ArrowDownToLine size={15} aria-hidden /> at the end of the address bar and press it.</>,
    <>No icon? Open the browser&apos;s menu and look for <strong>Install Onboad</strong> or <strong>Open in Onboad</strong>.</>,
    <>If it says open, Onboad is already on this computer.</>,
  ],
  other: [
    <>This browser may not be able to install apps.</>,
    <>Open Onboad in <strong>Chrome</strong> or <strong>Edge</strong> and sign in.</>,
    <>Press <strong>Get the app</strong> there.</>,
  ],
};

/** One press where the browser allows it, and clear steps where it does not. */
export const useGetApp = (): { way: InstallWay; getApp: () => void; steps: React.ReactNode } => {
  const way = useInstallWay();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const getApp = () => {
    if (way !== 'now') return setOpen(true);
    void install().then((yes) => { if (yes) toast(`Onboad is on this ${DEVICE}. Open it like any other app.`); }, () => setOpen(true));
  };
  const steps = way === 'installed' || way === 'now' ? null : (
    <Modal open={open} onClose={() => setOpen(false)} title="Get the app" note={`Put Onboad on this ${DEVICE}, beside your other apps`} footer={<Button tone="ink" onClick={() => setOpen(false)}>Done</Button>}>
      <div className="ob-getapp-steps">
        <motion.img src="/icons/app-192.png" alt="" width={76} height={76} initial={{ scale: 0.6, rotate: -10, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.08 }} />
        <ol>
          {STEPS[way].map((step, i) => (
            <motion.li key={i} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.12 + i * 0.07 }}><span>{step}</span></motion.li>
          ))}
        </ol>
      </div>
      <p className="ob-muted">It opens in its own window and starts faster. Your company&apos;s records are never kept on the {DEVICE}.</p>
    </Modal>
  );
  return { way, getApp, steps };
};

/** The quiet button at the bottom of the menu. It goes away once Onboad is installed. */
export const GetAppButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { way, getApp, steps } = useGetApp();
  return (
    <>
      <AnimatePresence initial={false}>
        {way !== 'installed' && (
          <motion.button type="button" className="ob-getapp" onClick={getApp} aria-label="Get the app" title={compact ? 'Get the app' : undefined} exit={{ opacity: 0, y: 8 }}>
            <img src="/icons/app-192.png" alt="" width={24} height={24} />
            {!compact && <span>Get the app</span>}
            {!compact && <i aria-hidden><ArrowDownToLine size={15} /></i>}
          </motion.button>
        )}
      </AnimatePresence>
      {steps}
    </>
  );
};

/** The same thing on the account page, where it also says when it is done. */
export const GetAppRow: React.FC = () => {
  const { way, getApp, steps } = useGetApp();
  return (
    <div className="ob-getapp-row">
      <img src="/icons/app-192.png" alt="" width={44} height={44} />
      <p>
        <strong>{way === 'installed' ? `Onboad is on this ${DEVICE}` : `Put Onboad on this ${DEVICE}`}</strong>
        <small>{way === 'installed' ? 'Open it like any other app.' : 'It opens in its own window, beside your other apps.'}</small>
      </p>
      {way === 'installed' ? <Check size={18} aria-hidden /> : <Button icon={ArrowDownToLine} onClick={getApp}>Get the app</Button>}
      {steps}
    </div>
  );
};
