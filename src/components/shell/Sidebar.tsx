import React from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, ChevronsUpDown, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useApi } from '../../lib/api/query';
import { useAlerts } from '../../lib/alerts';
import { useOrgNavigate, useOrgPath } from '../../lib/hooks';
import { laterFor } from '../../lib/later';
import type { GoalsPage } from '../../types/api';
import { percent, quarterLabel } from '../../lib/format';
import { Avatar } from '../ui/kit';
import { GetAppButton } from './GetApp';
import { groupFor, leafFor, navFor } from './nav';
import { Popover } from './Popover';

const spring = { type: 'spring', stiffness: 460, damping: 38 } as const;

/** Company name at the top. Switching reloads every screen for that company. */
export const CompanySwitcher: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { org, companies, company: current } = useWorkspace();
  const go = useOrgNavigate();
  return (
    <Popover
      label="Switch company"
      align="start"
      width={240}
      button={({ open, toggle }) => (
        <button type="button" className="ob-company" onClick={toggle} aria-expanded={open} aria-label={`Company: ${current.name}. Switch company`} title={compact ? current.name : undefined}>
          <img src="/logo.jpg" alt="" />
          {!compact && (
            <>
              <span>
                <strong>Onboad</strong>
                <small>{current.name}</small>
              </span>
              <ChevronsUpDown size={15} aria-hidden />
            </>
          )}
        </button>
      )}
    >
      {(close) => (
        <>
          <p className="ob-menu-label">Your companies</p>
          {companies.map((company) => (
            <button
              key={company.slug}
              type="button"
              className="ob-menu-item"
              onClick={() => {
                close();
                if (company.slug !== org) go('home', company.slug);
              }}
            >
              <Avatar name={company.name} size="sm" title={false} />
              {company.name}
              {company.slug === org && <Check size={15} />}
            </button>
          ))}
          <Link className="ob-menu-item" to="/create-company" onClick={close}><Plus size={16} aria-hidden /> Create another company</Link>
        </>
      )}
    </Popover>
  );
};

const Sidebar: React.FC = () => {
  const { can, prefs, setPrefs, at, filters } = useWorkspace();
  const { path, to } = useOrgPath();
  const { unreadMessages } = useAlerts();
  const collapsed = prefs.collapsed;
  const groups = navFor(can);
  const activeLeaf = leafFor(path);
  const activeGroup = groupFor(path);
  const openId = prefs.openGroup || activeGroup?.id;

  const card = useApi<GoalsPage>(at(`/goals?quarter=${filters.quarter}`), { keep: true }).data?.scores.all;

  return (
    <aside className={`ob-sidebar ${collapsed ? 'is-collapsed' : ''}`} aria-label="Main">
      <div className="ob-sidebar-top">
        <CompanySwitcher compact={collapsed} />
      </div>

      <nav className="ob-nav" aria-label="Workspace">
        {groups.map((group) => {
          const Icon = group.icon;
          const active = group.id === activeGroup?.id;
          const open = !collapsed && openId === group.id && group.children.length > 1;
          const count = group.id === 'messages' ? unreadMessages : 0;
          return (
            <div key={group.id} className="ob-nav-group">
              <div className={`ob-nav-item ${active ? 'is-active' : ''}`}>
                {active && <motion.span className="ob-nav-pill" layoutId="nav-pill" transition={spring} />}
                <Link to={to(group.children[0].path)} title={collapsed ? group.label : undefined} aria-label={group.label} onClick={() => setPrefs({ openGroup: group.id })}>
                  <Icon size={18} aria-hidden />
                  {!collapsed && <span>{group.label}</span>}
                  {count > 0 && <em>{count}</em>}
                  {!collapsed && laterFor(group.children[0].path) && <small className="ob-soon">Soon</small>}
                </Link>
                {!collapsed && group.children.length > 1 && (
                  <button type="button" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} ${group.label} pages`} onClick={() => setPrefs({ openGroup: open ? 'none' : group.id })}>
                    <motion.span animate={{ rotate: open ? 180 : 0 }}>
                      <ChevronDown size={15} />
                    </motion.span>
                  </button>
                )}
              </div>
              <AnimatePresence initial={false}>
                {open && (
                  <motion.ul className="ob-subnav" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
                    {group.children.map((leaf) => (
                      <li key={leaf.path}>
                        <Link to={to(leaf.path)} className={leaf === activeLeaf ? 'is-active' : ''} aria-current={leaf === activeLeaf ? 'page' : undefined}>
                          {leaf === activeLeaf && <motion.i layoutId="subnav-dot" transition={spring} />}
                          {leaf.label}
                          {laterFor(leaf.path) && <small className="ob-soon">Soon</small>}
                        </Link>
                      </li>
                    ))}
                  </motion.ul>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </nav>

      <div className="ob-sidebar-foot">
        {!collapsed && card && card.committed > 0 && (
          <Link to={to('work/goals')} className="ob-foot-goal">
            <span>
              {quarterLabel(filters.quarter)} goals <strong>{percent(card.successRate)}</strong>
            </span>
            <span className="ob-meter">
              <motion.i animate={{ width: `${(card.successRate ?? 0) * 100}%` }} initial={{ width: 0 }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
            </span>
            <small>
              {card.achieved} of {card.committed} achieved
            </small>
          </Link>
        )}
        <GetAppButton compact={collapsed} />
        <button type="button" className="ob-collapse" onClick={() => setPrefs({ collapsed: !collapsed })} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : undefined}>
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          {!collapsed && 'Collapse'}
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
