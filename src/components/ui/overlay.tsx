import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { Button, stagger } from './kit';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps focus inside, closes on Escape, and gives focus back afterwards. */
const useDialog = (open: boolean, onClose: () => void) => {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current;
    const first = box?.querySelector<HTMLElement>('[data-autofocus], input, select, textarea') ?? box;
    first?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (event: KeyboardEvent) => {
      // Only the top dialog answers, so a dialog on a drawer closes on its own.
      const open = document.querySelectorAll('[data-dialog]');
      if (open[open.length - 1] !== box) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        close.current();
      }
      if (event.key !== 'Tab' || !box) return;
      const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const [start, end] = [items[0], items[items.length - 1]];
      if (event.shiftKey && (document.activeElement === start || document.activeElement === box)) {
        event.preventDefault();
        end.focus();
      } else if (!event.shiftKey && document.activeElement === end) {
        event.preventDefault();
        start.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, [open]);

  return ref;
};

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  note?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}

/** A centred dialog. On phones it becomes a sheet that rises from the bottom. */
export const Modal: React.FC<DialogProps> = (props) => <Dialog {...props} kind="modal" />;

/** A side panel for looking at one record without losing the list behind it. */
export const Drawer: React.FC<DialogProps> = (props) => <Dialog {...props} kind="drawer" />;

const Dialog: React.FC<DialogProps & { kind: 'modal' | 'drawer' }> = ({ open, onClose, title, note, children, footer, wide, kind }) => {
  const ref = useDialog(open, onClose);
  const titleId = useId();
  const from = kind === 'drawer' ? { x: 60, opacity: 0 } : { y: 28, scale: 0.97, opacity: 0 };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className={`ob-overlay is-${kind}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div
            ref={ref}
            data-dialog
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className={`ob-dialog ${wide ? 'is-wide' : ''}`}
            initial={from}
            animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
            exit={{ ...from, transition: { duration: 0.16, ease: 'easeIn' } }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
          >
            <header>
              <div>
                <h2 id={titleId}>{title}</h2>
                {note && <p>{note}</p>}
              </div>
              <Button tone="quiet" size="sm" icon={X} onClick={onClose} aria-label="Close" />
            </header>
            <motion.div className="ob-dialog-body" variants={stagger} initial="hidden" animate="show">{children}</motion.div>
            {footer && <footer>{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

/** Asks for a written reason before something that cannot be quietly undone. */
export const ReasonDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  note: string;
  confirm: string;
  danger?: boolean;
  onConfirm: (reason: string) => void;
}> = ({ open, onClose, title, note, confirm, danger, onConfirm }) => {
  const [reason, setReason] = React.useState('');
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      note={note}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            tone={danger ? 'danger' : 'ink'}
            disabled={reason.trim().length < 3}
            onClick={() => {
              onConfirm(reason.trim());
              onClose();
            }}
          >
            {confirm}
          </Button>
        </>
      }
    >
      <label className="ob-field is-wide">
        <span className="ob-label">Reason</span>
        <textarea className="ob-input" rows={3} data-autofocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="This is kept in the history" />
      </label>
    </Modal>
  );
};
