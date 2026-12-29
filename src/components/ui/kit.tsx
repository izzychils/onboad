import React, { useId } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Check, Info, Search, X } from 'lucide-react';
import { useNames } from '../../context/NamesContext';
import { useAddressPart } from '../../lib/address';
import { initials } from '../../lib/format';

/* The workspace kit. Same pieces as the product mock on the landing page:
   ink on a pale page, hairline outlines, no fills, round pills. */

export const rise = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] } },
};
export const slide = {
  hidden: { opacity: 0, x: -10 },
  show: { opacity: 1, x: 0, transition: { duration: 0.34, ease: [0.22, 1, 0.36, 1] } },
};
export const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.045 } } };

/* -------------------------------------------------------------------- page */

export const Page: React.FC<{
  title: React.ReactNode;
  lead?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, lead, aside, children, className = '' }) => {
  React.useEffect(() => {
    if (typeof title === 'string') document.title = `${title} | Onboad`;
  }, [title]);
  return (
    <motion.div className={`ob-page ${className}`} variants={stagger} initial="hidden" animate="show">
      <motion.header className="ob-page-head" variants={rise}>
        <div>
          <h1>{title}</h1>
          {lead && <p>{lead}</p>}
        </div>
        {aside && <div className="ob-page-aside">{aside}</div>}
      </motion.header>
      {children}
    </motion.div>
  );
};

export const Panel: React.FC<{
  title?: React.ReactNode;
  note?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bare?: boolean;
}> = ({ title, note, action, children, className = '', bare }) => (
  <motion.section className={`ob-panel ${bare ? 'is-bare' : ''} ${className}`} variants={rise}>
    {(title || action) && (
      <div className="ob-panel-head">
        <div>
          {title && <h2>{title}</h2>}
          {note && <p>{note}</p>}
        </div>
        {action}
      </div>
    )}
    {children}
  </motion.section>
);

/* ----------------------------------------------------------------- buttons */

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'ink' | 'glass' | 'quiet' | 'danger';
  size?: 'sm' | 'md';
  icon?: React.ElementType;
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ tone = 'glass', size = 'md', icon: Icon, className = '', children, type = 'button', ...rest }, ref) => (
    <button ref={ref} type={type} className={`ob-btn is-${tone} is-${size} ${children ? '' : 'is-icon'} ${className}`} {...rest}>
      {Icon && <Icon size={size === 'sm' ? 15 : 17} aria-hidden />}
      {children}
    </button>
  )
);
Button.displayName = 'Button';

export const LinkButton: React.FC<{ to: string; tone?: 'ink' | 'glass' | 'quiet'; size?: 'sm' | 'md'; icon?: React.ElementType; children: React.ReactNode }> = ({
  to,
  tone = 'glass',
  size = 'md',
  icon: Icon,
  children,
}) => (
  <Link to={to} className={`ob-btn is-${tone} is-${size}`}>
    {Icon && <Icon size={size === 'sm' ? 15 : 17} aria-hidden />}
    {children}
  </Link>
);

/* ------------------------------------------------------------------ people */

const TONES = ['ink', 'grey', 'bronze', 'slate', 'olive'] as const;
const toneOf = (name: string) => TONES[Array.from(name).reduce((sum, c) => sum + c.charCodeAt(0), 0) % TONES.length];

export const Avatar: React.FC<{ name: string; photo?: string | null; size?: 'sm' | 'md' | 'lg'; title?: boolean }> = ({ name, photo, size = 'md', title = true }) => (
  <span className={`ob-avatar is-${size} av-${toneOf(name)}`} title={title ? name : undefined} aria-hidden>
    {photo ? <img src={photo} alt="" loading="lazy" /> : initials(name) || '?'}
  </span>
);

export const AvatarStack: React.FC<{ names: string[]; max?: number }> = ({ names, max = 4 }) => (
  <span className="ob-stack" role="img" aria-label={names.join(', ')}>
    {names.slice(0, max).map((name, i) => (
      <motion.span key={name} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.05 }}>
        <Avatar name={name} />
      </motion.span>
    ))}
    {names.length > max && <span className="ob-avatar is-md av-more">+{names.length - max}</span>}
  </span>
);

export const PersonChip: React.FC<{ id?: string | null }> = ({ id }) => {
  const { personName, photoOf } = useNames();
  const name = personName(id);
  return (
    <span className="ob-person">
      <Avatar name={name} photo={photoOf(id)} size="sm" title={false} />
      <span>{name}</span>
    </span>
  );
};

/* ------------------------------------------------------------------ status */

export type Tone = 'neutral' | 'ink' | 'good' | 'warn' | 'bad' | 'info';

const STATUS_TONE: Record<string, Tone> = {
  Draft: 'neutral', Backlog: 'neutral', Ready: 'info', Doing: 'ink', Blocked: 'bad', Review: 'warn', Done: 'good',
  Submitted: 'warn', Approved: 'info', Posted: 'ink', Reconciled: 'good', Reversed: 'neutral', Rejected: 'bad',
  Issued: 'info', 'Part paid': 'warn', Paid: 'good', Overdue: 'bad', Void: 'neutral',
  Lead: 'neutral', Contacted: 'neutral', Demo: 'info', Trial: 'info', Active: 'good', 'At risk': 'bad', Churned: 'neutral',
  New: 'warn', Triaged: 'info', 'In progress': 'ink', 'Waiting on customer': 'warn', Resolved: 'good', Closed: 'neutral',
  'Under review': 'info', 'Awaiting signatures': 'warn', Expiring: 'warn', Expired: 'bad', Terminated: 'neutral', Archived: 'neutral',
  Planned: 'neutral', 'On hold': 'warn', Requested: 'warn', High: 'good', Medium: 'warn', Low: 'neutral',
  'Change waiting': 'warn', 'Waiting for approval': 'warn', 'Not due yet': 'info',
  Achieved: 'good', 'Partly achieved': 'warn', Missed: 'bad', 'Overdue, no result': 'bad', 'Not measured': 'neutral',
  Matched: 'good', Unmatched: 'warn', Excluded: 'neutral', Available: 'good', 'In a meeting': 'warn', Away: 'neutral', 'On leave': 'neutral',
  Critical: 'bad', Major: 'warn', Minor: 'neutral', Urgent: 'bad',
};

export const Badge: React.FC<{ children: string; tone?: Tone }> = ({ children, tone }) => (
  <span className={`ob-badge is-${tone ?? STATUS_TONE[children] ?? 'neutral'}`}>{children}</span>
);

export const Pill: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="ob-pill">{children}</span>;

/** There are four chart colours. Units after the fourth share the grey one. */
export const seriesColor = (slot: number): string => (slot >= 1 && slot <= 4 ? `var(--series-${slot})` : 'var(--series-rest)');

export const UnitTag: React.FC<{ id?: string | null }> = ({ id }) => {
  const { unitTag } = useNames();
  const found = unitTag(id);
  if (!found) return null;
  return (
    <span className="ob-unit">
      <i style={{ background: seriesColor(found.slot) }} />
      {found.name}
    </span>
  );
};

export const Meter: React.FC<{ value: number; label: string; tone?: 'ink' | 'auto' | 'amber' }> = ({ value, label, tone = 'ink' }) => {
  const share = Math.min(1, Math.max(0, value));
  const look = tone === 'auto' ? (value > 1 ? 'bad' : value >= 0.9 ? 'warn' : 'ink') : tone;
  return (
    <span className={`ob-meter is-${look}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <motion.i initial={{ width: 0 }} animate={{ width: `${share * 100}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.1 }} />
    </span>
  );
};

/* ------------------------------------------------------------------- tiles */

export const Stats: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <motion.div className="ob-stats" variants={stagger}>
    {children}
  </motion.div>
);

export const Stat: React.FC<{
  label: string;
  value: string;
  note?: React.ReactNode;
  /** Signed change against the named period in `note`. */
  delta?: number | null;
  goodWhen?: 'up' | 'down';
  to?: string;
}> = ({ label, value, note, delta, goodWhen = 'up', to }) => {
  const good = delta === undefined || delta === null || delta === 0 ? null : delta > 0 === (goodWhen === 'up');
  const body = (
    <>
      <span className="ob-stat-label">{label}</span>
      <strong className="ob-stat-value">{value}</strong>
      {(note || typeof delta === 'number') && (
        <span className="ob-stat-note">
          {typeof delta === 'number' && Number.isFinite(delta) && (
            <em className={good === null ? '' : good ? 'is-good' : 'is-bad'}>
              {delta >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
              {Math.abs(Math.round(delta * 100))}%
            </em>
          )}
          {note}
        </span>
      )}
    </>
  );
  return (
    <motion.div className="ob-stat" variants={rise} whileHover={to ? { y: -3 } : undefined}>
      {to ? <Link to={to}>{body}</Link> : body}
    </motion.div>
  );
};

/* -------------------------------------------------------------------- tabs */

/** A piece of page state kept in the URL, so links and Back keep their place. */
export const useParam = (key: string, fallback = ''): [string, (value: string) => void] => {
  const { params, set } = useAddressPart();
  return [params.get(key) ?? fallback, (value) => set(key, value === fallback || value === '' ? null : value)];
};

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: ReadonlyArray<{ id: T; label: string; icon?: React.ElementType; count?: number }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  const group = useId();
  return (
    <div className="ob-segmented" role="group" aria-label={label}>
      {options.map((option) => {
        const Icon = option.icon;
        const active = option.id === value;
        return (
          <button key={option.id} type="button" aria-pressed={active} className={active ? 'is-active' : ''} onClick={() => onChange(option.id)}>
            {active && <motion.span className="ob-segmented-thumb" layoutId={group} transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
            {Icon && <Icon size={15} aria-hidden />}
            <span>{option.label}</span>
            {option.count !== undefined && <em>{option.count}</em>}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------- forms */

export const Field: React.FC<{ label: string; hint?: React.ReactNode; error?: string; wide?: boolean; children: React.ReactElement }> = ({
  label,
  hint,
  error,
  wide,
  children,
}) => {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div className={`ob-field ${wide ? 'is-wide' : ''} ${error ? 'has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {React.cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? noteId : undefined })}
      {(error || hint) && (
        <small id={noteId} role={error ? 'alert' : undefined}>
          {error || hint}
        </small>
      )}
    </div>
  );
};

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className = '', ...rest }, ref) => (
  <input ref={ref} className={`ob-input ${className}`} {...rest} />
));
Input.displayName = 'Input';

export const TextArea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({ className = '', ...rest }) => (
  <textarea className={`ob-input ${className}`} rows={3} {...rest} />
);

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({ className = '', children, ...rest }) => (
  <select className={`ob-input ob-select ${className}`} {...rest}>
    {children}
  </select>
);

export const SearchBox: React.FC<{ value: string; onChange: (value: string) => void; placeholder: string }> = ({ value, onChange, placeholder }) => (
  <label className="ob-search">
    <Search size={16} aria-hidden />
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    {value && (
      <button type="button" onClick={() => onChange('')} aria-label="Clear search">
        <X size={14} />
      </button>
    )}
  </label>
);

export const Toggle: React.FC<{ checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }> = ({ checked, onChange, label, disabled }) => (
  <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className={`ob-toggle ${checked ? 'is-on' : ''}`} onClick={() => onChange(!checked)}>
    <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 34 }} />
  </button>
);

/** The round tick from the landing page, drawn when it is ticked. */
export const Tick: React.FC<{ checked: boolean; onChange?: () => void; label: string; disabled?: boolean }> = ({ checked, onChange, label, disabled }) => (
  <button type="button" role="checkbox" aria-checked={checked} aria-label={label} disabled={disabled || !onChange} className={`ob-tick ${checked ? 'is-on' : ''}`} onClick={(e) => { e.stopPropagation(); onChange?.(); }}>
    <svg viewBox="0 0 20 20" aria-hidden>
      <circle cx="10" cy="10" r="8" />
      <motion.path d="M6.4 10.3l2.5 2.5 4.9-5.2" initial={false} animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }} transition={{ duration: 0.28 }} />
    </svg>
  </button>
);

/* -------------------------------------------------------------------- rows */

export const RowList: React.FC<{ children: React.ReactNode; label?: string }> = ({ children, label }) => (
  <motion.ul className="ob-rows" variants={stagger} aria-label={label}>
    <AnimatePresence>{children}</AnimatePresence>
  </motion.ul>
);

export const Row: React.FC<{
  lead?: React.ReactNode;
  title: React.ReactNode;
  detail?: React.ReactNode;
  end?: React.ReactNode;
  done?: boolean;
  onOpen?: () => void;
  to?: string;
}> = ({ lead, title, detail, end, done, onOpen, to }) => {
  const text = (
    <>
      <span className="ob-row-title">{title}</span>
      {detail && <span className="ob-row-detail">{detail}</span>}
    </>
  );
  return (
    <motion.li layout="position" className={`ob-row ${done ? 'is-done' : ''} ${onOpen || to ? 'is-link' : ''}`} variants={slide} exit={{ opacity: 0, x: 24, transition: { duration: 0.22 } }}>
      {lead}
      {to ? (
        <Link className="ob-row-main" to={to}>{text}</Link>
      ) : onOpen ? (
        <button type="button" className="ob-row-main" onClick={onOpen}>{text}</button>
      ) : (
        <div className="ob-row-main">{text}</div>
      )}
      {end && <div className="ob-row-end">{end}</div>}
    </motion.li>
  );
};

export const Group: React.FC<{ label: string; count?: number; children: React.ReactNode }> = ({ label, count, children }) => (
  <section className="ob-group">
    <h3>
      {label}
      {count !== undefined && <em>{count}</em>}
    </h3>
    {children}
  </section>
);

/* --------------------------------------------------------------- the rest */

export const Empty: React.FC<{ icon: React.ElementType; title: string; children?: React.ReactNode; action?: React.ReactNode }> = ({ icon: Icon, title, children, action }) => (
  <motion.div className="ob-empty" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
    <span>
      <Icon size={22} aria-hidden />
    </span>
    <h3>{title}</h3>
    {children && <p>{children}</p>}
    {action}
  </motion.div>
);

export const Notice: React.FC<{ tone?: 'info' | 'warn' | 'good'; children: React.ReactNode; action?: React.ReactNode }> = ({ tone = 'info', children, action }) => {
  const Icon = tone === 'warn' ? AlertTriangle : tone === 'good' ? Check : Info;
  return (
    <motion.div className={`ob-notice is-${tone}`} variants={rise}>
      <Icon size={17} aria-hidden />
      <div>{children}</div>
      {action}
    </motion.div>
  );
};

export const Facts: React.FC<{ items: Array<[label: string, value: React.ReactNode]> }> = ({ items }) => (
  <dl className="ob-facts">
    {items.map(([label, value]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>{value ?? '-'}</dd>
      </div>
    ))}
  </dl>
);

export const Timeline: React.FC<{ items: Array<{ at: string; by: string | null; text: string }>; format: (iso: string) => string }> = ({ items, format }) => {
  const { personName } = useNames();
  return (
    <ol className="ob-timeline">
      {[...items].sort((a, b) => b.at.localeCompare(a.at)).map((item, i) => (
        <li key={`${item.at}-${i}`}>
          <strong>{item.text}</strong>
          <span>
            {personName(item.by)}, {format(item.at)}
          </span>
        </li>
      ))}
    </ol>
  );
};
