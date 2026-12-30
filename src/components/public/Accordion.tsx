import React, { useId } from 'react';
import { Plus } from 'lucide-react';

/** A question that opens to show its answer. CSS does the opening: framer-motion puts the
    window's scroll position back when it animates to "auto", which cuts off a scroll in progress. */
export const Fold: React.FC<{
  title: React.ReactNode;
  note?: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  id?: string;
}> = ({ title, note, open, onToggle, children, id }) => {
  const panel = useId();
  return (
    <div id={id} className={`pg-fold ${open ? 'is-open' : ''}`}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
          <span>{title}{note && <small>{note}</small>}</span>
          <Plus size={19} aria-hidden />
        </button>
      </h3>
      <div id={panel} className="pg-fold-body">
        <div><div className="pg-fold-text">{children}</div></div>
      </div>
    </div>
  );
};
