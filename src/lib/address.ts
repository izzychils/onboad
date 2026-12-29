import { useSearchParams } from 'react-router-dom';

/**
 * Changes one part of the address after the question mark. It starts from the
 * address bar, so two changes in the same moment both count.
 */
export const useAddressPart = () => {
  const [params, setParams] = useSearchParams();
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(window.location.search);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };
  return { params, set };
};
