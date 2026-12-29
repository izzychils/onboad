import React from 'react';
import { Download } from 'lucide-react';
import { SAMPLE, fileUrl, send } from '../../lib/api/client';
import { download } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import { Button } from './kit';

/**
 * A file the backend makes. The sign-in cookie goes with an ordinary link, so
 * that is all it takes. The sample site has no backend to link to, so there a
 * CSV is made in the browser and a PDF is the browser's own print window.
 */
export const FileLink: React.FC<{ path: string; tone?: 'ink' | 'glass' | 'quiet'; size?: 'sm' | 'md'; icon?: React.ElementType; children: string }> = ({ path, tone = 'glass', size = 'md', icon: Icon = Download, children }) => {
  const toast = useToast();
  if (!SAMPLE) {
    return (
      <a className={`ob-btn is-${tone} is-${size}`} href={fileUrl(path)} target="_blank" rel="noreferrer">
        <Icon size={size === 'sm' ? 15 : 17} aria-hidden />
        {children}
      </a>
    );
  }
  const make = async () => {
    if (path.includes('/pdf')) return window.print();
    try {
      const file = await send<{ name: string; text: string }>('GET', path);
      download(file.name, file.text);
    } catch (reason) {
      toast(reason instanceof Error ? reason.message : 'That file could not be made.', 'problem');
    }
  };
  return <Button tone={tone} size={size} icon={Icon} onClick={() => void make()}>{children}</Button>;
};
