import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, rise } from './kit';

export interface Column<T> {
  id: string;
  label: string;
  cell: (row: T) => React.ReactNode;
  /** Give a sortable value to let people sort by this column. */
  sort?: (row: T) => string | number;
  align?: 'end';
  /** Hidden on phones, where each row becomes a small card. */
  minor?: boolean;
}

interface DataTableProps<T> {
  label: string;
  rows: T[];
  columns: Column<T>[];
  rowId: (row: T) => string;
  onOpen?: (row: T) => void;
  empty?: React.ReactNode;
  pageSize?: number;
  initialSort?: { id: string; desc?: boolean };
  foot?: React.ReactNode;
  selected?: Set<string>;
  onSelect?: (id: string) => void;
}

export function DataTable<T>({ label, rows, columns, rowId, onOpen, empty, pageSize = 12, initialSort, foot, selected, onSelect }: DataTableProps<T>) {
  const [sort, setSort] = useState(initialSort);
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    const by = columns.find((c) => c.id === sort?.id)?.sort;
    if (!by) return rows;
    return [...rows].sort((a, b) => {
      const [x, y] = [by(a), by(b)];
      const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return sort?.desc ? -order : order;
    });
  }, [rows, columns, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const at = Math.min(page, pages - 1);
  const shown = sorted.slice(at * pageSize, (at + 1) * pageSize);

  if (rows.length === 0 && empty) return <>{empty}</>;

  return (
    <motion.div className="ob-table-wrap" variants={rise}>
      <div className="ob-table-scroll">
        <table className="ob-table" aria-label={label}>
          <thead>
            <tr>
              {onSelect && <th className="is-check" aria-label="Select" />}
              {columns.map((column) => (
                <th key={column.id} className={column.align === 'end' ? 'is-end' : ''} aria-sort={sort?.id === column.id ? (sort.desc ? 'descending' : 'ascending') : undefined}>
                  {column.sort ? (
                    <button type="button" onClick={() => setSort({ id: column.id, desc: sort?.id === column.id ? !sort.desc : column.align === 'end' })}>
                      {column.label}
                      {sort?.id === column.id && (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, i) => {
              const id = rowId(row);
              return (
                <motion.tr
                  key={id}
                  className={`${onOpen ? 'is-link' : ''} ${selected?.has(id) ? 'is-selected' : ''}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i, 10) * 0.018, duration: 0.24 }}
                  onClick={onOpen ? () => onOpen(row) : undefined}
                >
                  {onSelect && (
                    <td className="is-check">
                      <input type="checkbox" checked={selected?.has(id) ?? false} onClick={(e) => e.stopPropagation()} onChange={() => onSelect(id)} aria-label="Select row" />
                    </td>
                  )}
                  {columns.map((column, c) => (
                    <td key={column.id} data-label={column.label} className={`${column.align === 'end' ? 'is-end' : ''} ${column.minor ? 'is-minor' : ''}`}>
                      {c === 0 && onOpen ? (
                        <button type="button" className="ob-cell-link" onClick={(e) => { e.stopPropagation(); onOpen(row); }}>
                          {column.cell(row)}
                        </button>
                      ) : (
                        column.cell(row)
                      )}
                    </td>
                  ))}
                </motion.tr>
              );
            })}
          </tbody>
          {foot && <tfoot>{foot}</tfoot>}
        </table>
      </div>
      {pages > 1 && (
        <div className="ob-pager">
          <span>
            {at * pageSize + 1} to {Math.min(sorted.length, (at + 1) * pageSize)} of {sorted.length}
          </span>
          <div>
            <Button size="sm" tone="quiet" icon={ChevronLeft} disabled={at === 0} onClick={() => setPage(at - 1)} aria-label="Previous page" />
            <Button size="sm" tone="quiet" icon={ChevronRight} disabled={at >= pages - 1} onClick={() => setPage(at + 1)} aria-label="Next page" />
          </div>
        </div>
      )}
    </motion.div>
  );
}
