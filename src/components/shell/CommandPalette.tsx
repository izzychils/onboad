import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, CheckSquare, Contact, CornerDownLeft, FolderKanban, Receipt, Repeat, Search, User2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { SAMPLE, query as ask } from '../../lib/api/client';
import { useApi } from '../../lib/api/query';
import type { Customer, InvoicesPage, Project, Task, TransactionsPage } from '../../types/api';
import { money } from '../../lib/format';
import { useOrgNavigate, useSettled } from '../../lib/hooks';
import { laterFor } from '../../lib/later';
import { creatorsFor, navFor } from './nav';

interface Item {
  key: string;
  group: string;
  title: string;
  detail?: string;
  icon: React.ElementType;
  to: string;
}

/** Ctrl+K: find a record, jump to a page, or start something new. */
export const CommandPalette: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { at, can, members, personName } = useWorkspace();
  const go = useOrgNavigate();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    setQuery('');
    setPicked(0);
    input.current?.focus();
    return () => before?.focus?.();
  }, [open]);

  // Each list has its own search in the backend, and only shows what this role may see.
  const typed = useSettled(query.trim(), 250);
  const q = open && typed.length > 1 ? typed : '';
  const tasks = useApi<Task[]>(q ? at(`/tasks${ask({ q })}`) : null);
  const customers = useApi<Customer[]>(q && can('customers.view') ? at(`/customers${ask({ q })}`) : null);
  const invoices = useApi<InvoicesPage>(q && can('invoice.view') ? at(`/invoices${ask({ q, limit: 5 })}`) : null);
  const transactions = useApi<TransactionsPage>(q && can('ledger.view') ? at(`/transactions${ask({ q, limit: 5 })}`) : null);
  const projects = useApi<Project[]>(q ? at('/projects') : null);
  const looking = query.trim() !== typed || [tasks, customers, invoices, transactions, projects].some((x) => x.loading && !x.data);

  const items = useMemo<Item[]>(() => {
    const words = query.trim().toLowerCase();
    const pages = navFor(can).flatMap((group) => group.children.filter((leaf) => !laterFor(leaf.path)).map((leaf) => ({ key: leaf.path, group: 'Go to', title: leaf.label, detail: group.label === leaf.label ? undefined : group.label, icon: leaf.icon, to: leaf.path })));
    const creators = creatorsFor(can).map((c) => ({ key: `new-${c.label}`, group: 'Create', title: `New ${c.label.toLowerCase()}`, detail: c.hint, icon: c.icon, to: c.to }));
    if (!words) return [...creators.slice(0, 4), ...pages.slice(0, 9)];
    const has = (text: string) => text.toLowerCase().includes(words);
    const group = 'Results';
    const found: Item[] = [
      ...members.filter((m) => has(`${m.name} ${m.title}`)).slice(0, 4).map((m) => ({ key: m.id, group, title: m.name, detail: `Person. ${m.title}`, icon: User2, to: `people?open=${m.id}` })),
      ...(customers.data ?? []).slice(0, 4).map((c) => ({ key: c.id, group, title: c.name, detail: `Customer. ${c.stage}`, icon: Contact, to: `customers/${c.id}` })),
      ...(tasks.data ?? []).slice(0, 4).map((t) => ({ key: t.id, group, title: t.title, detail: `Task. ${t.status}${t.assigneeId ? `, ${personName(t.assigneeId)}` : ''}`, icon: CheckSquare, to: `work/tasks?open=${t.id}` })),
      ...(projects.data ?? []).filter((p) => has(p.name)).slice(0, 3).map((p) => ({ key: p.id, group, title: p.name, detail: `Project. ${p.status}`, icon: FolderKanban, to: `work/projects/${p.id}` })),
      ...(invoices.data?.invoices ?? []).slice(0, 4).map((i) => ({ key: i.id, group, title: i.number, detail: `Invoice. ${money(i.total, i.currency)}, ${i.label.toLowerCase()}`, icon: Receipt, to: `finance/invoices/${i.id}` })),
      ...(transactions.data?.transactions ?? []).slice(0, 4).map((t) => ({ key: t.id, group, title: t.counterparty || t.ref, detail: `Transaction. ${t.ref}, ${money(t.amount, t.currency)}`, icon: Repeat, to: `finance/transactions?open=${t.id}` })),
    ];
    // The page that also searches chat, files and contracts is on the sample site only.
    const all: Item[] = SAMPLE ? [{ key: 'all', group, title: 'Search everything', detail: 'Also chat, documents and contracts', icon: ArrowRight, to: `search?q=${encodeURIComponent(query.trim())}` }] : [];
    return [...found, ...all, ...pages.filter((p) => has(p.title)).slice(0, 4), ...creators.filter((c) => has(c.title)).slice(0, 3)];
  }, [query, can, members, personName, tasks.data, customers.data, invoices.data, transactions.data, projects.data]);

  useEffect(() => setPicked(0), [query]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [picked]);

  const pick = (item?: Item) => {
    if (!item) return;
    onClose();
    go(item.to);
  };

  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setPicked((i) => (i + 1) % Math.max(1, items.length)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setPicked((i) => (i - 1 + items.length) % Math.max(1, items.length)); }
    else if (event.key === 'Enter') { event.preventDefault(); pick(items[picked]); }
    else if (event.key === 'Escape') onClose();
    else if (event.key === 'Tab') event.preventDefault();
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="ob-overlay is-palette" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div className="ob-palette" role="dialog" aria-modal="true" aria-label="Search" initial={{ opacity: 0, y: -18, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }} transition={{ type: 'spring', stiffness: 460, damping: 36 }} onKeyDown={onKey}>
            <div className="ob-palette-input">
              <Search size={18} aria-hidden />
              <input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search or jump to" role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={items[picked] ? `palette-${picked}` : undefined} aria-label="Search the workspace" />
              <kbd>Esc</kbd>
            </div>
            <div className="ob-palette-list" ref={list} id="palette-list" role="listbox" aria-label="Results" aria-busy={looking}>
              {items.length === 0 && <p className="ob-pop-empty">{looking ? 'Looking' : `No match for "${query}". Results only cover what your role can open.`}</p>}
              {items.map((item, i) => (
                <React.Fragment key={item.key}>
                  {items[i - 1]?.group !== item.group && <p className="ob-menu-label">{item.group}</p>}
                  <button type="button" id={`palette-${i}`} role="option" aria-selected={i === picked} tabIndex={-1} className="ob-menu-item" onMouseMove={() => picked !== i && setPicked(i)} onClick={() => pick(item)}>
                    {i === picked && <motion.span className="ob-palette-at" layoutId="palette-at" transition={{ type: 'spring', stiffness: 700, damping: 46 }} />}
                    <item.icon size={17} aria-hidden />
                    <span>
                      {item.title}
                      {item.detail && <small>{item.detail}</small>}
                    </span>
                    {i === picked && <CornerDownLeft size={14} />}
                  </button>
                </React.Fragment>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
