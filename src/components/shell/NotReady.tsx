import React from 'react';
import { Search } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useOrgPath } from '../../lib/hooks';
import type { Later } from '../../lib/later';
import { Empty, LinkButton, Page } from '../ui/kit';
import { leafFor } from './nav';

/** Stands in for a page the backend cannot fill yet, instead of made-up records. */
const NotReady: React.FC<{ page: Later }> = ({ page: { title, will, now } }) => {
  const { can } = useWorkspace();
  const { path, to } = useOrgPath();
  const open = now && (!now.need || now.need.some(can)) ? now : undefined;
  return (
    <Page title={title}>
      <Empty icon={leafFor(path)?.icon ?? Search} title="Coming soon" action={open && <LinkButton tone="ink" to={to(open.to)}>{open.label}</LinkButton>}>
        We are still building this page. It will {will}{open && ` ${open.text}`}
      </Empty>
    </Page>
  );
};

export default NotReady;
