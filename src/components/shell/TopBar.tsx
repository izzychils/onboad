import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bell, CalendarRange, Check, ChevronDown, LogOut, Plus, Search, ShieldCheck, User2 } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { SAMPLE, send } from '../../lib/api/client';
import { forget, refresh } from '../../lib/api/query';
import { askForAlerts, useAlerts } from '../../lib/alerts';
import { useOrgNavigate, useOrgPath } from '../../lib/hooks';
import type { CurrencyCode } from '../../types/api';
import { ROLE_LABEL } from '../../lib/access';
import { quarterLabel, relativeDay } from '../../lib/format';
import { Avatar, Button, Field, Select } from '../ui/kit';
import { PushOffer } from './DeviceNotifications';
import { creatorsFor } from './nav';
import { Popover } from './Popover';
import { CompanySwitcher } from './Sidebar';

/** Unit, quarter and currency in one place. Every page reads the same three. */
export const ScopeFilter: React.FC = () => {
  const { filters, setFilters, units, quarters } = useWorkspace();
  const unitName = filters.unitId === 'all' ? 'All units' : units.find((u) => u.id === filters.unitId)?.name;
  return (
    <Popover
      label="Filters for every page"
      align="start"
      width={280}
      button={({ open, toggle }) => (
        <button type="button" className="ob-scope" onClick={toggle} aria-expanded={open}>
          <CalendarRange size={15} aria-hidden />
          <span>{unitName}</span>
          <i />
          <span>{quarterLabel(filters.quarter)}</span>
          {filters.currency !== 'all' && (
            <>
              <i />
              <span>{filters.currency}</span>
            </>
          )}
          <ChevronDown size={14} aria-hidden />
        </button>
      )}
    >
      {() => (
        <div className="ob-scope-form">
          <Field label="Product or unit">
            <Select value={filters.unitId} onChange={(e) => setFilters({ unitId: e.target.value })}>
              <option value="all">All units</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>{unit.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Quarter">
            <Select value={filters.quarter} onChange={(e) => setFilters({ quarter: e.target.value })}>
              {[...quarters].reverse().map((quarter) => (
                <option key={quarter} value={quarter}>{quarterLabel(quarter)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Currency" hint="Limits invoices and transactions. Reports are always in naira.">
            <Select value={filters.currency} onChange={(e) => setFilters({ currency: e.target.value as 'all' | CurrencyCode })}>
              <option value="all">Every currency</option>
              <option value="NGN">Naira</option>
              <option value="USD">US dollar</option>
              <option value="EUR">Euro</option>
              <option value="GBP">Pound sterling</option>
            </Select>
          </Field>
        </div>
      )}
    </Popover>
  );
};

const QuickCreate: React.FC = () => {
  const { can } = useWorkspace();
  const go = useOrgNavigate();
  return (
    <Popover
      label="Create"
      width={280}
      className="is-create"
      button={({ open, toggle }) => (
        <Button tone="ink" onClick={toggle} aria-expanded={open} aria-label="Create new">
          <motion.span animate={{ rotate: open ? 45 : 0 }} style={{ display: 'flex' }}>
            <Plus size={17} />
          </motion.span>
          <span className="ob-hide-phone">New</span>
        </Button>
      )}
    >
      {(close) =>
        creatorsFor(can).map((item) => (
          <button key={item.label} type="button" className="ob-menu-item" onClick={() => { close(); go(item.to); }}>
            <item.icon size={17} aria-hidden />
            <span>
              {item.label}
              <small>{item.hint}</small>
            </span>
          </button>
        ))
      }
    </Popover>
  );
};

const Notifications: React.FC = () => {
  const { at } = useWorkspace();
  const go = useOrgNavigate();
  const { alerts, unread: count, ready, loading } = useAlerts();
  const items = alerts.slice(0, 12);
  const markRead = (what: { ids: string[] } | { all: true }) => void send('POST', at('/alerts/read'), what).then(() => refresh('/alerts'), () => undefined);

  return (
    <Popover
      label="Notifications"
      width={360}
      button={({ open, toggle }) => (
        <button type="button" className="ob-round" onClick={() => { askForAlerts(); toggle(); }} aria-expanded={open} aria-label={`Notifications, ${count} unread`}>
          <Bell size={18} />
          {count > 0 && (
            <motion.em key={count} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 520, damping: 20 }}>
              {count}
            </motion.em>
          )}
        </button>
      )}
    >
      {(close) => (
        <>
          <div className="ob-pop-head">
            <strong>Notifications</strong>
            {count > 0 && (
              <button type="button" className="ob-link" onClick={() => markRead({ all: true })}>
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 && <p className="ob-pop-empty">{loading ? 'Looking' : ready ? 'Nothing yet. Mentions, approvals and reminders will show up here.' : 'Alerts are not live yet. Open Approvals to see what waits for you.'}</p>}
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ob-menu-item ob-notification ${item.read ? '' : 'is-new'}`}
              onClick={() => {
                close();
                if (!item.read) markRead({ ids: [item.id] });
                go(item.link);
              }}
            >
              <span>
                {item.title}
                <small>{item.body}</small>
                <small>
                  {relativeDay(item.at)}
                  {item.ruleId && ', sent by a rule'}
                </small>
              </span>
            </button>
          ))}
          {ready && <PushOffer />}
        </>
      )}
    </Popover>
  );
};

const AccountMenu: React.FC = () => {
  const { me, members } = useWorkspace();
  const { signOut, reload } = useSession();
  const { to } = useOrgPath();
  const people = members.filter((m) => m.status === 'active');
  const become = async (memberId: string) => {
    await send('POST', '/sample-person', { memberId });
    forget();
    await reload();
    await refresh();
  };
  return (
    <Popover
      label="Your account"
      width={300}
      button={({ open, toggle }) => (
        <button type="button" className="ob-account" onClick={toggle} aria-expanded={open} aria-label={`Account: ${me.name}, ${ROLE_LABEL[me.accessRole]}`}>
          <Avatar name={me.name} photo={me.photo} title={false} />
        </button>
      )}
    >
      {(close) => (
        <>
          <div className="ob-account-head">
            <Avatar name={me.name} photo={me.photo} title={false} />
            <div>
              <strong>{me.name}</strong>
              <small>{ROLE_LABEL[me.accessRole]}</small>
            </div>
          </div>
          <Link className="ob-menu-item" to={to('profile')} onClick={close}>
            <User2 size={16} aria-hidden />
            Your profile
          </Link>
          <Link className="ob-menu-item" to="/account/security" onClick={close}>
            <ShieldCheck size={16} aria-hidden />
            Account and security
          </Link>
          <button type="button" className="ob-menu-item" onClick={() => { close(); void signOut(); }}>
            <LogOut size={16} aria-hidden />
            Sign out
          </button>
          {SAMPLE && <p className="ob-menu-label">Sample people. Pick one to see what their role sees.</p>}
          {SAMPLE && people.map((person) => (
            <button key={person.id} type="button" className="ob-menu-item" onClick={() => { close(); void become(person.id); }}>
              <Avatar name={person.name} size="sm" title={false} />
              <span>
                {person.name}
                <small>{ROLE_LABEL[person.accessRole]}</small>
              </span>
              {person.id === me.id && <Check size={15} />}
            </button>
          ))}
        </>
      )}
    </Popover>
  );
};

const TopBar: React.FC<{ onSearch: () => void }> = ({ onSearch }) => (
  <header className="ob-topbar">
    <div className="ob-topbar-company">
      <CompanySwitcher />
    </div>
    <ScopeFilter />
    <button type="button" className="ob-find" onClick={onSearch} aria-label="Search the workspace">
      <Search size={16} aria-hidden />
      <span>Search people, tasks, customers, invoices</span>
      <kbd>Ctrl K</kbd>
    </button>
    <QuickCreate />
    <Notifications />
    <AccountMenu />
  </header>
);

export default TopBar;
