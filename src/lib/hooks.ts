import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { useAddressPart } from './address';

/** Paths inside a company are written without the "/o/company" part. */
export const useOrgPath = () => {
  const { org } = useWorkspace();
  const { pathname } = useLocation();
  const root = `/o/${org}/`;
  return {
    path: pathname.startsWith(root) ? pathname.slice(root.length).replace(/\/$/, '') : '',
    to: useCallback((path: string) => root + path, [root]),
  };
};

export const useOrgNavigate = () => {
  const { org } = useWorkspace();
  const navigate = useNavigate();
  return useCallback((path: string, company = org) => navigate(`/o/${company}/${path}`), [navigate, org]);
};

/** `?new=1` opens the create form, so quick create works from any page. */
export const useCreateFlag = (allowed = true): [boolean, (open: boolean) => void] => {
  const { params, set: change } = useAddressPart();
  const set = (open: boolean) => change('new', open ? '1' : null);
  return [allowed && params.get('new') === '1', set];
};

/** What someone types, once they pause. */
export const useSettled = (value: string, ms = 300): string => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
};

/** One key for each time a form opens, so pressing twice saves once. */
export const useFormKey = (open: boolean): string => {
  const [key, setKey] = useState(() => newKey());
  useEffect(() => {
    if (open) setKey(newKey());
  }, [open]);
  return key;
};

const newKey = (): string =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

const watchNetwork = (watcher: () => void) => {
  window.addEventListener('online', watcher);
  window.addEventListener('offline', watcher);
  return () => {
    window.removeEventListener('online', watcher);
    window.removeEventListener('offline', watcher);
  };
};
export const useOnline = (): boolean => useSyncExternalStore(watchNetwork, () => navigator.onLine);

export const useIsPhone = () => {
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 760px)');
    const update = () => setPhone(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
};
