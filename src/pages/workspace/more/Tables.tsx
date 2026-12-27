import React, { useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowLeft, ArrowUp, Download, Plus, Save, Sigma, Table2, Trash2, Upload } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { CellValue, ColumnType, SmartTable, TableColumn, TableRow } from '../../../types/workspace';
import { parseCsv, parseDate, toCsv } from '../../../lib/csv';
import { evaluate, FORMULA_HELP } from '../../../lib/formula';
import { dateTime, day, download, money, parseMoney, patch, plural, today, uid } from '../../../lib/format';
import { useCreateFlag, useOrgNavigate, useOrgPath } from '../../../lib/hooks';
import { Badge, Button, Empty, Field, Input, LinkButton, Page, Pill, SearchBox, Select, TextArea, Tick, Timeline, UnitTag, rise, stagger } from '../../../components/ui/kit';
import { Drawer, Modal } from '../../../components/ui/overlay';

const TYPES: Array<{ id: ColumnType; label: string }> = [
  { id: 'text', label: 'Text' }, { id: 'number', label: 'Number' }, { id: 'currency', label: 'Naira' }, { id: 'date', label: 'Date' }, { id: 'dropdown', label: 'Choice' },
  { id: 'checkbox', label: 'Tick box' }, { id: 'person', label: 'Person' }, { id: 'customer', label: 'Customer' }, { id: 'formula', label: 'Formula' },
];
const isNumeric = (type: ColumnType) => type === 'number' || type === 'currency' || type === 'formula';

/** A cell as a plain number. Naira is held in kobo, so formulas see whole naira. */
const numberIn = (table: SmartTable, row: TableRow, column: TableColumn, depth = 0): number => {
  if (column.type === 'formula') {
    if (depth > 6) throw new Error('These formulas point at each other');
    return evaluate(column.formula ?? '', (name) => {
      const found = table.columns.find((c) => c.name.toLowerCase() === name.toLowerCase());
      if (!found) throw new Error(`No column called ${name}`);
      return numberIn(table, row, found, depth + 1);
    });
  }
  const value = row.cells[column.id];
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value !== 'number') return 0;
  return column.type === 'currency' ? value / 100 : value;
};
/** True when a formula is worked out from money, so its answer is money too. */
const givesMoney = (table: SmartTable, column: TableColumn): boolean =>
  column.type === 'currency' || (column.type === 'formula' && table.columns.some((c) => c.id !== column.id && c.type === 'currency' && (column.formula ?? '').toLowerCase().includes(`{${c.name.toLowerCase()}}`)));

const Tables: React.FC = () => {
  const { view, me, can, act, inUnit } = useWorkspace();
  const { to } = useOrgPath();
  const go = useOrgNavigate();
  const manage = can('tables.manage');
  const [creating, setCreating] = useCreateFlag(manage);
  const [draft, setDraft] = useState({ name: '', description: '', unitId: view.units[0]?.id ?? '' });
  const picker = useRef<HTMLInputElement>(null);
  const tables = view.tables.filter((t) => inUnit(t.unitId));
  const add = (name: string, columns: TableColumn[], rows: TableRow[]) => {
    const id = uid('tb');
    const ok = act('Made a smart table', name, (data, context) => {
      if (!name.trim()) throw new ActionError('Give the table a name.');
      return { ...data, tables: [...data.tables, { id, name: name.trim(), description: draft.description.trim(), unitId: draft.unitId, columns, rows, views: [], history: [{ at: context.now, by: me.id, text: rows.length ? `Made from a file with ${plural(rows.length, 'row')}` : 'Table made' }] }] };
    }, 'Table made');
    if (ok) go(`tables/${id}`);
  };
  const fromFile = async (file?: File) => {
    if (!file) return;
    const grid = parseCsv(await file.text());
    const header = grid[0] ?? [];
    const body = grid.slice(1, 501);
    const columns = header.map((name, i): TableColumn => {
      const values = body.map((r) => r[i] ?? '').filter(Boolean);
      const every = (test: (v: string) => boolean) => values.length > 0 && values.every(test);
      return { id: `c${i + 1}`, name: name || `Column ${i + 1}`, type: every((v) => parseDate(v) !== null) ? 'date' : every((v) => parseMoney(v) !== null) ? 'number' : 'text' };
    });
    add(draft.name || file.name.replace(/\.[^.]+$/, ''), columns, body.map((r) => ({ id: uid('tr'), cells: Object.fromEntries(columns.map((c, i) => [c.id, c.type === 'number' ? (r[i] ? (parseMoney(r[i]) ?? 0) / 100 : null) : c.type === 'date' ? parseDate(r[i] ?? '') : r[i] ?? ''])) })));
  };
  return (
    <Page title="Smart tables" lead="For the lists that do not fit anywhere else. They add up, they sort, and they know your people and customers." aside={manage && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New table</Button>}>
      {tables.length === 0 ? <Empty icon={Table2} title="No tables yet" action={manage && <Button icon={Plus} onClick={() => setCreating(true)}>New table</Button>}>Start with a blank one, or bring in a CSV.</Empty> : (
        <motion.ul className="ob-tiles" variants={stagger}>
          {tables.map((t) => (
            <motion.li key={t.id} variants={rise} whileHover={{ y: -4 }}>
              <Link to={to(`tables/${t.id}`)} className="ob-tile">
                <header><Table2 size={18} aria-hidden /><UnitTag id={t.unitId} /></header>
                <h2>{t.name}</h2>
                <p>{t.description || 'No description'}</p>
                <span className="ob-table-peek" aria-hidden>{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</span>
                <footer><small>{plural(t.rows.length, 'row')}, {plural(t.columns.length, 'column')}</small></footer>
              </Link>
            </motion.li>
          ))}
        </motion.ul>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title="New table" footer={<><Button icon={Upload} onClick={() => picker.current?.click()}>Start from a CSV</Button><Button tone="ink" onClick={() => add(draft.name, [{ id: 'c1', name: 'Name', type: 'text' }, { id: 'c2', name: 'Owner', type: 'person' }, { id: 'c3', name: 'Date', type: 'date' }], [{ id: uid('tr'), cells: {} }])}>Start blank</Button></>}>
        <div className="ob-form">
          <Field label="Name" wide><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <Field label="What is it for?" wide><TextArea rows={2} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
          <Field label="Unit" wide><Select value={draft.unitId} onChange={(e) => setDraft({ ...draft, unitId: e.target.value })}>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        </div>
        <input ref={picker} type="file" accept=".csv,text/csv" hidden onChange={(e) => { void fromFile(e.target.files?.[0]); e.target.value = ''; }} />
      </Modal>
    </Page>
  );
};

/* ---------------------------------------------------------------- one table */

export const TableDetail: React.FC = () => {
  const { id = '' } = useParams();
  const { view, me, can, act, personName } = useWorkspace();
  const { to } = useOrgPath();
  const manage = can('tables.manage');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ id: string; desc: boolean } | null>(null);
  const [group, setGroup] = useState('');
  const [viewId, setViewId] = useState('');
  const [at, setAt] = useState<[number, number]>([0, 0]);
  const [editing, setEditing] = useState<string | null>(null);
  const [column, setColumn] = useState<TableColumn | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState('');
  const grid = useRef<HTMLTableElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const table = view.tables.find((t) => t.id === id);

  const text = (t: SmartTable, row: TableRow, c: TableColumn): string => {
    const value = row.cells[c.id];
    if (c.type === 'formula') {
      const parts = t.columns.filter((x) => x.type !== 'formula' && (c.formula ?? '').toLowerCase().includes(`{${x.name.toLowerCase()}}`));
      if (parts.some((x) => row.cells[x.id] === null || row.cells[x.id] === undefined)) return '';
      try {
        const n = numberIn(t, row, c);
        return !Number.isFinite(n) ? 'Cannot divide by 0' : givesMoney(t, c) ? money(Math.round(n * 100)) : n.toLocaleString('en-NG', { maximumFractionDigits: 2 });
      } catch (error) { return error instanceof Error ? error.message : 'Check the formula'; }
    }
    if (value === null || value === undefined || value === '') return '';
    if (c.type === 'checkbox') return value ? 'Yes' : 'No';
    if (c.type === 'currency') return money(Number(value));
    if (c.type === 'number') return Number(value).toLocaleString('en-NG', { maximumFractionDigits: 2 });
    if (c.type === 'date') return day(String(value));
    if (c.type === 'person') return personName(String(value));
    if (c.type === 'customer') return view.customers.find((x) => x.id === value)?.name ?? 'Not visible to you';
    return String(value);
  };
  const order = (t: SmartTable, row: TableRow, c: TableColumn): string | number => {
    if (!isNumeric(c.type)) return c.type === 'date' ? String(row.cells[c.id] ?? '') : text(t, row, c).toLowerCase();
    try { return numberIn(t, row, c); } catch { return 0; }
  };
  const groups = useMemo(() => {
    if (!table) return [];
    const words = query.trim().toLowerCase();
    let rows = table.rows.filter((r) => !words || table.columns.some((c) => text(table, r, c).toLowerCase().includes(words)));
    const by = table.columns.find((c) => c.id === sort?.id);
    if (by) rows = [...rows].sort((a, b) => { const [x, y] = [order(table, a, by), order(table, b, by)]; return (x < y ? -1 : x > y ? 1 : 0) * (sort?.desc ? -1 : 1); });
    const split = table.columns.find((c) => c.id === group);
    if (!split) return [{ label: '', rows }];
    const names = Array.from(new Set([...(split.options ?? []), ...rows.map((r) => text(table, r, split))]));
    return names.map((label) => ({ label: label || 'Empty', rows: rows.filter((r) => text(table, r, split) === label) })).filter((g) => g.rows.length);
    // `text` and `order` only read what is listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, query, sort, group, view.members, view.customers]);

  if (!table) return <Page title="Smart table"><Empty icon={Table2} title="This table is not available" action={<LinkButton to={to('tables')}>All tables</LinkButton>}>It may belong to a unit you cannot open.</Empty></Page>;
  const rows = groups.flatMap((g) => g.rows);

  const save = (label: string, next: Partial<SmartTable>, toast?: string) =>
    act('Changed a smart table', `${table.name}: ${label}`, (data, context) => {
      if (!context.can('tables.manage')) throw new ActionError('Your role can read tables but not change them.');
      return { ...data, tables: patch(data.tables, table.id, { ...next, history: [...table.history, { at: context.now, by: me.id, text: label }].slice(-120) }) };
    }, toast);
  const write = (row: TableRow, c: TableColumn, value: CellValue) => {
    if ((row.cells[c.id] ?? null) === value) return;
    save(`${c.name} set to ${value === null || value === '' ? 'empty' : text(table, { ...row, cells: { ...row.cells, [c.id]: value } }, c)}`, { rows: patch(table.rows, row.id, { cells: { ...row.cells, [c.id]: value } }) });
  };
  const read = (c: TableColumn, raw: string): CellValue | undefined => {
    const value = raw.trim();
    if (!value) return null;
    if (c.type === 'currency') return parseMoney(value) ?? undefined;
    if (c.type === 'number') { const n = Number(value.replace(/,/g, '')); return Number.isFinite(n) ? n : undefined; }
    if (c.type === 'date') return parseDate(value) ?? undefined;
    if (c.type === 'checkbox') return /^(yes|true|1)$/i.test(value);
    if (c.type === 'person') return view.members.find((m) => m.name.toLowerCase() === value.toLowerCase() || m.id === value)?.id;
    if (c.type === 'customer') return view.customers.find((m) => m.name.toLowerCase() === value.toLowerCase() || m.id === value)?.id;
    if (c.type === 'dropdown') return c.options?.find((o) => o.toLowerCase() === value.toLowerCase());
    return value;
  };
  const focus = (r: number, c: number) => {
    const next: [number, number] = [Math.max(0, Math.min(rows.length - 1, r)), Math.max(0, Math.min(table.columns.length - 1, c))];
    setAt(next);
    window.requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-at="${next.join('-')}"]`)?.focus());
  };
  const finish = (raw: string, move: [number, number]) => {
    const row = rows[at[0]];
    const c = table.columns[at[1]];
    const value = read(c, raw);
    setEditing(null);
    if (value === undefined) setProblem(`"${raw}" does not fit in ${c.name}, so the old value was kept.`);
    else { setProblem(''); write(row, c, value); }
    focus(at[0] + move[0], at[1] + move[1]);
  };
  const start = (row: TableRow, c: TableColumn, typed?: string) => {
    if (!manage || c.type === 'formula') return;
    if (c.type === 'checkbox') return write(row, c, !row.cells[c.id]);
    const value = row.cells[c.id];
    setEditing(typed && !['date', 'person', 'customer', 'dropdown'].includes(c.type) ? typed : value === null || value === undefined ? '' : c.type === 'currency' ? String(Number(value) / 100) : String(value));
  };
  const onKey = (event: React.KeyboardEvent, row: TableRow, c: TableColumn) => {
    if (editing !== null) return;
    const step: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (step[event.key]) { event.preventDefault(); focus(at[0] + step[event.key][0], at[1] + step[event.key][1]); }
    else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); focus(at[0], event.key === 'Home' ? 0 : table.columns.length); }
    else if (event.key === 'Enter' || event.key === 'F2' || event.key === ' ') { event.preventDefault(); start(row, c); }
    else if ((event.key === 'Delete' || event.key === 'Backspace') && manage && c.type !== 'formula') { event.preventDefault(); write(row, c, null); }
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); start(row, c, event.key); }
  };
  const total = (list: TableRow[], c: TableColumn) => {
    if (c.type === 'checkbox') return `${list.filter((r) => r.cells[c.id]).length} of ${list.length}`;
    if (c.type !== 'number' && c.type !== 'currency') return '';
    const sum = list.reduce((n, r) => n + Number(r.cells[c.id] ?? 0), 0);
    return c.type === 'currency' ? money(sum) : sum.toLocaleString('en-NG');
  };
  const applyView = (next: string) => {
    const v = table.views.find((x) => x.id === next);
    setViewId(next);
    setSort(v?.sortBy ? { id: v.sortBy, desc: Boolean(v.desc) } : null);
    setGroup(v?.groupBy ?? '');
    setQuery(v?.filter ?? '');
  };
  const importRows = async (file?: File) => {
    if (!file) return;
    const [header = [], ...body] = parseCsv(await file.text());
    const map = header.map((name) => table.columns.find((c) => c.type !== 'formula' && c.name.toLowerCase() === name.toLowerCase()));
    if (!map.some(Boolean)) return setProblem('None of the columns in that file match this table.');
    let missed = 0;
    const added = body.slice(0, 500).map((r): TableRow => ({ id: uid('tr'), cells: Object.fromEntries(map.flatMap((c, i) => { if (!c) return []; const value = read(c, r[i] ?? ''); if (value === undefined) missed += 1; return [[c.id, value ?? null] as [string, CellValue]]; })) }));
    if (save(`Added ${plural(added.length, 'row')} from ${file.name}`, { rows: [...table.rows, ...added] }, `${plural(added.length, 'row')} added`)) setProblem(missed ? `${plural(missed, 'value')} did not fit and were left empty.` : '');
  };
  const exportCsv = () => download(`${table.name}.csv`, toCsv([table.columns.map((c) => c.name), ...rows.map((r) => table.columns.map((c) => { if (!isNumeric(c.type)) return c.type === 'date' ? String(r.cells[c.id] ?? '') : text(table, r, c); try { return r.cells[c.id] === null && c.type !== 'formula' ? '' : Number(numberIn(table, r, c).toFixed(2)); } catch { return ''; } }))]));
  const saveColumn = () => {
    if (!column) return;
    if (!column.name.trim()) return setProblem('Give the column a name.');
    if (table.columns.some((c) => c.id !== column.id && c.name.toLowerCase() === column.name.trim().toLowerCase())) return setProblem('Another column already has that name.');
    const next = { ...column, name: column.name.trim(), options: column.type === 'dropdown' ? (column.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined, formula: column.type === 'formula' ? column.formula : undefined };
    const before = table.columns.find((c) => c.id === column.id);
    const columns = before ? table.columns.map((c) => (c.id === column.id ? next : next.name !== before.name && c.formula ? { ...c, formula: c.formula.split(`{${before.name}}`).join(`{${next.name}}`) } : c)) : [...table.columns, { ...next, id: uid('c') }];
    if (next.type === 'formula') {
      try { const sample = { ...table, columns }; numberIn(sample, table.rows[0] ?? { id: '', cells: {} }, columns[before ? columns.findIndex((c) => c.id === column.id) : columns.length - 1]); } catch (error) { return setProblem(error instanceof Error ? error.message : 'Check the formula.'); }
    }
    const rowsNext = before && before.type !== next.type ? table.rows.map((r) => ({ ...r, cells: { ...r.cells, [column.id]: next.type === 'formula' ? null : read(next, before.type === 'currency' ? String(Number(r.cells[before.id] ?? 0) / 100) : String(r.cells[before.id] ?? '')) ?? null } })) : table.rows;
    if (save(before ? `Changed the column ${next.name}` : `Added the column ${next.name}`, { columns, rows: rowsNext }, before ? 'Column saved' : 'Column added')) { setColumn(null); setProblem(''); }
  };

  let line = -1;
  return (
    <Page title={table.name} lead={table.description} aside={<><LinkButton tone="quiet" icon={ArrowLeft} to={to('tables')}>Tables</LinkButton><Button onClick={() => setHistory(true)}>History</Button>{can('export') && <Button icon={Download} onClick={exportCsv}>CSV</Button>}{manage && <Button icon={Upload} onClick={() => picker.current?.click()}>Import</Button>}</>}>
      <div className="ob-toolbar">
        <div className="ob-chips" role="group" aria-label="Saved views">
          {[{ id: '', name: 'Everything' }, ...table.views].map((v) => <button key={v.id} type="button" aria-pressed={viewId === v.id} className={`ob-chip ${viewId === v.id ? 'is-on' : ''}`} onClick={() => applyView(v.id)}>{v.name}</button>)}
          {manage && (query || sort || group) && !viewId && <Button size="sm" tone="quiet" icon={Save} onClick={() => setSaving('')}>Save this view</Button>}
        </div>
        <SearchBox value={query} onChange={(v) => { setQuery(v); setViewId(''); }} placeholder="Find in this table" />
        <Select aria-label="Group by" value={group} onChange={(e) => { setGroup(e.target.value); setViewId(''); }}><option value="">No groups</option>{table.columns.filter((c) => ['dropdown', 'person', 'customer', 'checkbox'].includes(c.type)).map((c) => <option key={c.id} value={c.id}>Group by {c.name.toLowerCase()}</option>)}</Select>
      </div>
      <AnimatePresence>{problem && !column && <motion.p className="ob-problem" role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>{problem}</motion.p>}</AnimatePresence>
      <div className="ob-grid-wrap" tabIndex={-1}>
        <table ref={grid} className="ob-grid" role="grid" aria-label={table.name}>
          <thead>
            <tr>
              {manage && <th className="ob-grid-tick"><span className="ob-sr">Choose</span></th>}
              {table.columns.map((c) => (
                <th key={c.id} scope="col" className={isNumeric(c.type) ? 'is-end' : ''} aria-sort={sort?.id === c.id ? (sort.desc ? 'descending' : 'ascending') : undefined}>
                  <button type="button" title="Sort" onClick={() => { setSort(sort?.id !== c.id ? { id: c.id, desc: false } : sort.desc ? null : { id: c.id, desc: true }); setViewId(''); }}>{c.type === 'formula' && <Sigma size={12} aria-label="Formula" />}{c.name}{sort?.id === c.id && (sort.desc ? <ArrowDown size={12} aria-hidden /> : <ArrowUp size={12} aria-hidden />)}</button>
                  {manage && <button type="button" className="ob-grid-edit" onClick={() => { setProblem(''); setColumn(c); }}>Edit<span className="ob-sr"> column {c.name}</span></button>}
                </th>
              ))}
              {manage && <th><Button size="sm" tone="quiet" icon={Plus} aria-label="Add a column" onClick={() => { setProblem(''); setColumn({ id: '', name: '', type: 'text' }); }} /></th>}
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.label || 'all'}>
              {g.label && <tr className="ob-grid-group"><th colSpan={table.columns.length + 2}>{g.label} <em>{g.rows.length}</em></th></tr>}
              {g.rows.map((row) => {
                line += 1;
                const r = line;
                return (
                  <motion.tr key={row.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(r, 14) * 0.02 }} className={picked.includes(row.id) ? 'is-picked' : ''}>
                    {manage && <td className="ob-grid-tick"><Tick checked={picked.includes(row.id)} onChange={() => setPicked((p) => (p.includes(row.id) ? p.filter((x) => x !== row.id) : [...p, row.id]))} label={`Choose row ${r + 1}`} /></td>}
                    {table.columns.map((c, ci) => {
                      const here = at[0] === r && at[1] === ci;
                      const shown = text(table, row, c);
                      let high = false;
                      if (c.highlightOver) { try { high = numberIn(table, row, c) * (givesMoney(table, c) ? 100 : 1) > c.highlightOver; } catch { high = false; } }
                      return (
                        <td key={c.id} role="gridcell" data-at={`${r}-${ci}`} tabIndex={here ? 0 : -1} aria-readonly={!manage || c.type === 'formula' || undefined} className={`${isNumeric(c.type) ? 'is-end' : ''} ${here ? 'is-here' : ''} ${high ? 'is-high' : ''} ${c.type === 'formula' ? 'is-formula' : ''}`} onClick={() => { if (here && editing !== null) return; setAt([r, ci]); if (c.type === 'checkbox') start(row, c); }} onDoubleClick={() => { setAt([r, ci]); start(row, c); }} onFocus={() => { if (!here) setAt([r, ci]); }} onKeyDown={(e) => onKey(e, row, c)}>
                          {here && editing !== null ? (
                            c.type === 'dropdown' || c.type === 'person' || c.type === 'customer' ? (
                              <select autoFocus aria-label={c.name} value={editing} onChange={(e) => finish(e.target.value, [0, 0])} onBlur={() => setEditing(null)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { setEditing(null); focus(r, ci); } }}>
                                <option value="">Empty</option>
                                {(c.type === 'dropdown' ? (c.options ?? []).map((o) => ({ id: o, name: o })) : c.type === 'person' ? view.members : view.customers).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                              </select>
                            ) : (
                              <input autoFocus aria-label={c.name} type={c.type === 'date' ? 'date' : 'text'} inputMode={isNumeric(c.type) ? 'decimal' : undefined} value={editing} onChange={(e) => setEditing(e.target.value)} onBlur={() => { if (editing !== null) finish(editing, [0, 0]); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(editing, [1, 0]); } else if (e.key === 'Tab') { e.preventDefault(); finish(editing, [0, e.shiftKey ? -1 : 1]); } else if (e.key === 'Escape') { setEditing(null); focus(r, ci); } }} />
                            )
                          ) : c.type === 'checkbox' ? <span className={`ob-grid-check ${row.cells[c.id] ? 'is-on' : ''}`}>{row.cells[c.id] ? 'Yes' : 'No'}</span> : c.type === 'dropdown' && shown ? <Pill>{shown}</Pill> : shown || <span className="ob-grid-empty" aria-label="Empty" />}
                        </td>
                      );
                    })}
                    {manage && <td />}
                  </motion.tr>
                );
              })}
            </tbody>
          ))}
          <tfoot><tr>{manage && <td />}{table.columns.map((c, i) => <td key={c.id} className={isNumeric(c.type) ? 'is-end' : ''}>{i === 0 && !total(rows, c) ? plural(rows.length, 'row') : total(rows, c)}</td>)}{manage && <td />}</tr></tfoot>
        </table>
      </div>
      <div className="ob-actions">
        {manage && <Button icon={Plus} onClick={() => { const row = { id: uid('tr'), cells: {} }; if (save('Added a row', { rows: [...table.rows, row] })) { applyView(''); const next = table.rows.length; setAt([next, 0]); window.setTimeout(() => grid.current?.querySelector<HTMLElement>(`[data-at="${next}-0"]`)?.focus(), 80); } }}>Add a row</Button>}
        {manage && picked.length > 0 && <Button tone="danger" icon={Trash2} onClick={() => setRemoving(true)}>Delete {plural(picked.length, 'row')}</Button>}
        {manage && <span className="ob-muted ob-hide-small">Arrow keys move. Enter edits. Escape keeps the old value.</span>}
        {!manage && <Badge>Read only</Badge>}
      </div>
      <input ref={picker} type="file" accept=".csv,text/csv" hidden onChange={(e) => { void importRows(e.target.files?.[0]); e.target.value = ''; }} />

      <Modal open={column !== null} onClose={() => { setColumn(null); setProblem(''); }} title={column?.id ? `Edit ${column.name}` : 'New column'} footer={<>{column?.id && table.columns.length > 1 && <Button tone="danger" onClick={() => { const used = table.columns.find((c) => c.formula?.includes(`{${column.name}}`)); if (used) return setProblem(`${used.name} uses this column in its formula. Change that first.`); if (save(`Removed the column ${column.name}`, { columns: table.columns.filter((c) => c.id !== column.id), views: table.views.filter((v) => v.sortBy !== column.id && v.groupBy !== column.id) }, 'Column removed')) { setColumn(null); applyView(''); setAt([0, 0]); } }}>Remove</Button>}<Button tone="ink" onClick={saveColumn}>Save column</Button></>}>
        {column && (
          <div className="ob-form">
            <Field label="Name"><Input value={column.name} onChange={(e) => setColumn({ ...column, name: e.target.value })} /></Field>
            <Field label="What goes in it?" hint={column.id ? 'Values that do not fit the new type are cleared.' : undefined}><Select value={column.type} onChange={(e) => setColumn({ ...column, type: e.target.value as ColumnType })}>{TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
            {column.type === 'dropdown' && <Field label="Choices" hint="One on each line." wide><TextArea value={(column.options ?? []).join('\n')} onChange={(e) => setColumn({ ...column, options: e.target.value.split('\n') })} /></Field>}
            {column.type === 'formula' && <Field label="Formula" hint={FORMULA_HELP} wide><Input value={column.formula ?? ''} onChange={(e) => setColumn({ ...column, formula: e.target.value })} placeholder="{Quantity} * {Unit cost}" /></Field>}
            {column.type === 'formula' && <div className="ob-chips">{table.columns.filter((c) => c.id !== column.id && (isNumeric(c.type) || c.type === 'checkbox')).map((c) => <button key={c.id} type="button" className="ob-chip" onClick={() => setColumn({ ...column, formula: `${column.formula ?? ''}{${c.name}}` })}>{c.name}</button>)}</div>}
            {isNumeric(column.type) && <Field label="Highlight when above" wide><Input inputMode="decimal" value={column.highlightOver === undefined ? '' : String(givesMoney(table, column) ? column.highlightOver / 100 : column.highlightOver)} onChange={(e) => { const n = Number(e.target.value.replace(/,/g, '')); setColumn({ ...column, highlightOver: e.target.value && Number.isFinite(n) ? n * (givesMoney(table, column) ? 100 : 1) : undefined }); }} /></Field>}
          </div>
        )}
        {problem && <p className="ob-problem" role="alert">{problem}</p>}
      </Modal>
      <Modal open={saving !== null} onClose={() => setSaving(null)} title="Save this view" note="Everyone who can open the table will see it." footer={<Button tone="ink" disabled={!saving?.trim()} onClick={() => { const v = { id: uid('v'), name: saving?.trim() ?? '', sortBy: sort?.id, desc: sort?.desc, groupBy: group || undefined, filter: query || undefined }; if (save(`Saved the view ${v.name}`, { views: [...table.views, v] }, 'View saved')) { setViewId(v.id); setSaving(null); } }}>Save view</Button>}>
        <Field label="Name"><Input autoFocus value={saving ?? ''} onChange={(e) => setSaving(e.target.value)} /></Field>
      </Modal>
      <Modal open={removing} onClose={() => setRemoving(false)} title={`Delete ${plural(picked.length, 'row')}?`}  footer={<><Button onClick={() => setRemoving(false)}>Keep them</Button><Button tone="danger" onClick={() => { if (save(`Deleted ${plural(picked.length, 'row')}`, { rows: table.rows.filter((r) => !picked.includes(r.id)) }, 'Deleted')) { setPicked([]); setRemoving(false); setAt([0, 0]); } }}>Delete</Button></>}><p>This cannot be undone. Export a CSV first if you may need them.</p></Modal>
      <Drawer open={history} onClose={() => setHistory(false)} title="History" note={`${table.name}, as of ${day(today())}`}><Timeline items={table.history} format={dateTime} /></Drawer>
    </Page>
  );
};

export default Tables;
