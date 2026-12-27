import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, CornerDownLeft, Search } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useOrgNavigate } from '../../lib/hooks';
import { buildIndex, runSearch } from '../../lib/search';
import { HIT_ICON } from './hitIcons';
import { CREATORS, navFor } from './nav';

interface Item {
  key: string;
  group: string;
  title: string;
  detail?: string;
  icon: React.ElementType;
  to: string;
}

/** Ctrl+K: search, jump to a page, or start something new. */
export const CommandPalette: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { view, me, paid, can } = useWorkspace();
  const go = useOrgNavigate();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    setQuery('');
    setAt(0);
    input.current?.focus();
    return () => before?.focus?.();
  }, [open]);

  const index = useMemo(() => (open ? buildIndex(view, me, paid) : []), [open, view, me, paid]);

  const items = useMemo<Item[]>(() => {
    const words = query.trim().toLowerCase();
    const pages = navFor(can).flatMap((group) => group.children.map((leaf) => ({ key: leaf.path, group: 'Go to', title: leaf.label, detail: group.label === leaf.label ? undefined : group.label, icon: leaf.icon, to: leaf.path })));
    const creators = CREATORS.filter((c) => !c.need || c.need.some(can)).map((c) => ({ key: `new-${c.label}`, group: 'Create', title: `New ${c.label.toLowerCase()}`, detail: c.hint, icon: c.icon, to: c.to }));
    if (!words) return [...creators.slice(0, 4), ...pages.slice(0, 9)];
    const hits = runSearch(index, words);
    const found: Item[] = hits.slice(0, 9).map((hit) => ({ key: hit.kind + hit.id, group: 'Results', title: hit.title, detail: `${hit.kind}. ${hit.detail}`, icon: HIT_ICON[hit.kind], to: hit.link }));
    const all: Item[] = hits.length > 9 ? [{ key: 'all', group: 'Results', title: `See all ${hits.length} results`, icon: ArrowRight, to: `search?q=${encodeURIComponent(query.trim())}` }] : [];
    const match = (item: Item) => item.title.toLowerCase().includes(words);
    return [...found, ...all, ...pages.filter(match).slice(0, 4), ...creators.filter(match).slice(0, 3)];
  }, [query, index, can]);

  useEffect(() => setAt(0), [query]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const pick = (item?: Item) => {
    if (!item) return;
    onClose();
    go(item.to);
  };

  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setAt((i) => (i + 1) % Math.max(1, items.length)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setAt((i) => (i - 1 + items.length) % Math.max(1, items.length)); }
    else if (event.key === 'Enter') { event.preventDefault(); pick(items[at]); }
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
              <input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search or jump to" role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={items[at] ? `palette-${at}` : undefined} aria-label="Search the workspace" />
              <kbd>Esc</kbd>
            </div>
            <div className="ob-palette-list" ref={list} id="palette-list" role="listbox" aria-label="Results">
              {items.length === 0 && <p className="ob-pop-empty">No match for "{query}". Results only cover what your role can open.</p>}
              {items.map((item, i) => (
                <React.Fragment key={item.key}>
                  {items[i - 1]?.group !== item.group && <p className="ob-menu-label">{item.group}</p>}
                  <button type="button" id={`palette-${i}`} role="option" aria-selected={i === at} tabIndex={-1} className="ob-menu-item" onMouseMove={() => at !== i && setAt(i)} onClick={() => pick(item)}>
                    {i === at && <motion.span className="ob-palette-at" layoutId="palette-at" transition={{ type: 'spring', stiffness: 700, damping: 46 }} />}
                    <item.icon size={17} aria-hidden />
                    <span>
                      {item.title}
                      {item.detail && <small>{item.detail}</small>}
                    </span>
                    {i === at && <CornerDownLeft size={14} />}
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
