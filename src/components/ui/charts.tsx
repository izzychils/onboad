import React, { useState } from 'react';
import { motion } from 'framer-motion';

/* Charts in the style of the landing page's report view: ink bars that grow
   from the baseline. Every chart has a legend for two or more series, a tooltip
   on hover and focus, and a table for screen readers. */

const ease = [0.22, 1, 0.36, 1] as const;

export interface Series {
  id: string;
  label: string;
  color: string;
  values: number[];
}

const niceMax = (value: number): number => {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * power >= value) ?? 10;
  return step * power;
};

const Legend: React.FC<{ series: Series[] }> = ({ series }) =>
  series.length > 1 ? (
    <div className="ob-legend">
      {series.map((s) => (
        <span key={s.id}>
          <i style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  ) : null;

/* A table ignores a width of 1px, so the box around it does the hiding. */
const HiddenTable: React.FC<{ title: string; labels: string[]; series: Series[]; format: (v: number) => string }> = ({ title, labels, series, format }) => (
  <div className="ob-sr">
    <table>
      <caption>{title}</caption>
      <thead>
        <tr>
          <th>Period</th>
          {series.map((s) => <th key={s.id}>{s.label}</th>)}
        </tr>
      </thead>
      <tbody>
        {labels.map((label, i) => (
          <tr key={label}>
            <th>{label}</th>
            {series.map((s) => <td key={s.id}>{format(s.values[i])}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** Grouped columns. Values below zero hang under the baseline. */
export const Columns: React.FC<{
  title: string;
  labels: string[];
  series: Series[];
  format: (value: number) => string;
  axis?: (value: number) => string;
  height?: number;
}> = ({ title, labels, series, format, axis = format, height = 220 }) => {
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.values);
  const top = niceMax(Math.max(0, ...all));
  const lowest = Math.min(0, ...all);
  const bottom = lowest < 0 ? -niceMax(-lowest) : 0;
  const span = top - bottom;
  const ticks = bottom < 0 ? [top, 0, bottom] : [top, top / 2, 0];
  const y = (value: number) => ((top - value) / span) * 100;

  return (
    <figure className="ob-chart">
      <Legend series={series} />
      <div className="ob-chart-plot" style={{ height }} onMouseLeave={() => setHover(null)}>
        {ticks.map((tick) => (
          <span key={tick} className={`ob-chart-tick ${tick === 0 ? 'is-zero' : ''}`} style={{ top: `${y(tick)}%` }}>
            <em>{axis(tick)}</em>
          </span>
        ))}
        <div className="ob-chart-cols">
          {labels.map((label, i) => (
            <div
              key={label}
              className={`ob-chart-col ${hover === i ? 'is-hover' : ''}`}
              tabIndex={0}
              aria-label={`${label}: ${series.map((s) => `${s.label} ${format(s.values[i])}`).join(', ')}`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            >
              {series.map((s, k) => {
                const value = s.values[i];
                const size = (Math.abs(value) / span) * 100;
                return (
                  <span key={s.id} className="ob-chart-slot">
                    <motion.i
                      className={value < 0 ? 'is-negative' : ''}
                      style={{ background: s.color, top: `${y(Math.max(0, value))}%`, height: `${size}%`, transformOrigin: value < 0 ? 'top' : 'bottom' }}
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.75, ease, delay: i * 0.045 + k * 0.06 }}
                    />
                  </span>
                );
              })}
              {hover === i && (
                <div className={`ob-tip ${i > labels.length / 2 ? 'is-left' : ''}`}>
                  <strong>{label}</strong>
                  {series.map((s) => (
                    <span key={s.id}>
                      <i style={{ background: s.color }} />
                      {s.label}
                      <b>{format(s.values[i])}</b>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="ob-chart-labels" aria-hidden>
        {labels.map((label) => <span key={label}>{label}</span>)}
      </div>
      <HiddenTable title={title} labels={labels} series={series} format={format} />
    </figure>
  );
};

/** Ranked horizontal bars with the value printed on every row. */
export const Bars: React.FC<{
  rows: Array<{ id: string; label: React.ReactNode; value: number; note?: string; color?: string }>;
  format: (value: number) => string;
  max?: number;
}> = ({ rows, format, max }) => {
  const top = max ?? Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className="ob-bars">
      {rows.map((row, i) => (
        <li key={row.id}>
          <div>
            <span>{row.label}</span>
            <strong>{format(row.value)}</strong>
          </div>
          <span className="ob-bar">
            <motion.i style={{ background: row.color ?? 'var(--ink-soft)' }} initial={{ width: 0 }} animate={{ width: `${(Math.abs(row.value) / top) * 100}%` }} transition={{ duration: 0.8, ease, delay: 0.08 + i * 0.05 }} />
          </span>
          {row.note && <small>{row.note}</small>}
        </li>
      ))}
    </ul>
  );
};

/** One whole split into parts, with the share printed in the legend. */
export const Parts: React.FC<{
  rows: Array<{ id: string; label: string; value: number; color: string }>;
  format: (value: number) => string;
}> = ({ rows, format }) => {
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const shown = rows.filter((r) => r.value > 0);
  if (!total) return <p className="ob-muted">Nothing to show for this period.</p>;
  return (
    <div className="ob-parts">
      <div className="ob-parts-bar">
        {shown.map((row, i) => (
          <motion.i key={row.id} title={`${row.label}: ${format(row.value)}`} style={{ background: row.color }} initial={{ flexGrow: 0 }} animate={{ flexGrow: row.value / total }} transition={{ duration: 0.8, ease, delay: i * 0.06 }} />
        ))}
      </div>
      <ul>
        {shown.map((row) => (
          <li key={row.id}>
            <i style={{ background: row.color }} />
            <span>{row.label}</span>
            <strong>{format(row.value)}</strong>
            <em>{Math.round((row.value / total) * 100)}%</em>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Circular progress, the one large figure on a page. */
export const Ring: React.FC<{ value: number; size?: number; label: string; caption?: string }> = ({ value, size = 132, label, caption }) => {
  const stroke = Math.max(6, size / 14);
  const radius = (size - stroke) / 2;
  const share = Math.min(1, Math.max(0, value));
  return (
    <div className="ob-ring" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${Math.round(share * 100)}%`}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} />
        <motion.circle
          className="is-value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: share }}
          transition={{ duration: 1.1, ease }}
        />
      </svg>
      <div>
        <strong style={{ fontSize: size / 4.4 }}>{Math.round(share * 100)}%</strong>
        {caption && <span>{caption}</span>}
      </div>
    </div>
  );
};
