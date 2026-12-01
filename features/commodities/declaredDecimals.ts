import { useEffect, useState } from 'react';
import { listDeclaredDecimalsAction } from './actions';

type Declared = Record<string, number>;

// Fetched once and shared by every amount field. Dropped when a commodity is
// saved or a journal is imported, so the next form sees the new decimals, and
// never kept after a failed or rate-limited fetch, so the next field retries.
let declaredDecimals: Promise<Declared> | null = null;

export const forgetDeclaredDecimals = () => {
  declaredDecimals = null;
};

const fetchDeclaredDecimals = (): Promise<Declared> => {
  // Null is a rate limit; a failed fetch is treated the same.
  const request = listDeclaredDecimalsAction()
    .catch(() => null)
    .then((value) => {
      if (value === null && declaredDecimals === request) {
        forgetDeclaredDecimals();
      }
      return value ?? {};
    });
  return request;
};

/** The shared decimals fetch, started on first use and reused until dropped. */
export const loadDeclaredDecimals = (): Promise<Declared> =>
  (declaredDecimals ??= fetchDeclaredDecimals());

/** Decimals each commodity (and alias) is declared to show; empty until loaded. */
export const useDeclaredDecimals = (): Declared => {
  const [declared, setDeclared] = useState<Declared>({});
  useEffect(() => {
    let live = true;
    void loadDeclaredDecimals().then((value) => {
      if (live) setDeclared(value);
    });
    return () => {
      live = false;
    };
  }, []);
  return declared;
};
