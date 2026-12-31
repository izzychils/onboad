import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAlerts } from '../../lib/alerts';
import { useOrgPath } from '../../lib/hooks';
import { laterFor } from '../../lib/later';
import { Modal } from '../ui/overlay';
import { GetAppButton } from './GetApp';
import { groupFor, leafFor, navFor } from './nav';

const spring = { type: 'spring', stiffness: 460, damping: 36 } as const;

/** Pages of the current section, as a row of pills under the top bar. */
export const SubNav: React.FC = () => {
  const { can } = useWorkspace();
  const { path, to } = useOrgPath();
  const active = groupFor(path);
  const group = navFor(can).find((g) => g.id === active?.id);
  const leaf = leafFor(path);
  if (!group || group.children.length < 2 || group.id === 'more') return null;
  return (
    <nav className="ob-subpills" aria-label={`${group.label} pages`}>
      {group.children.map((item) => (
        <Link key={item.path} to={to(item.path)} className={item === leaf ? 'is-active' : ''} aria-current={item === leaf ? 'page' : undefined}>
          {item === leaf && <motion.span layoutId="subpill" className="ob-segmented-thumb" transition={spring} />}
          <span>{item.label}{laterFor(item.path) && <small className="ob-soon">Soon</small>}</span>
        </Link>
      ))}
    </nav>
  );
};

/** The same five destinations, fixed to the bottom. More opens a sheet. */
export const MobileNav: React.FC = () => {
  const { can } = useWorkspace();
  const { path, to } = useOrgPath();
  const { unreadMessages } = useAlerts();
  const [sheet, setSheet] = useState(false);
  const active = groupFor(path);
  const groups = navFor(can);
  const more = groups.find((g) => g.id === 'more');
  useEffect(() => setSheet(false), [path]);

  return (
    <>
      <nav className="ob-tabbar" aria-label="Main">
        {groups.map((group) => {
          const on = group.id === active?.id;
          const inner = (
            <>
              {on && <motion.span className="ob-tabbar-pill" layoutId="tab-pill" transition={spring} />}
              <group.icon size={20} aria-hidden />
              <span>{group.label}</span>
              {group.id === 'messages' && unreadMessages > 0 && <em>{unreadMessages}</em>}
            </>
          );
          return group.id === 'more' ? (
            <button key={group.id} type="button" className={on ? 'is-active' : ''} aria-expanded={sheet} onClick={() => setSheet(true)}>{inner}</button>
          ) : (
            <Link key={group.id} to={to(group.children[0].path)} className={on ? 'is-active' : ''} aria-current={on ? 'page' : undefined}>{inner}</Link>
          );
        })}
      </nav>
      <Modal open={sheet} onClose={() => setSheet(false)} title="More">
        <div className="ob-module-grid">
          {more?.children.map((leaf, i) => (
            <motion.div key={leaf.path} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
              <Link to={to(leaf.path)} onClick={() => setSheet(false)}>
                <leaf.icon size={20} aria-hidden />
                {leaf.label}
                {laterFor(leaf.path) && <small className="ob-soon">Soon</small>}
              </Link>
            </motion.div>
          ))}
        </div>
        <GetAppButton />
      </Modal>
    </>
  );
};
