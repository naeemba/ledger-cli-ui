import { cache } from 'react';
import 'server-only';
import { getBaseCurrency } from './getBaseCurrency';
import { parseCommodityList } from './parseCommodityList';
import runLedger from '@/utils/runLedger';

/** The journal's commodities, base first (as getBaseCurrency names it), listed once. */
export const getAvailableCurrencies = cache(
  async (): Promise<{ currencies: string[]; base: string }> => {
    const [stdout, base] = await Promise.all([
      runLedger(['commodities']),
      getBaseCurrency(),
    ]);
    return { currencies: parseCommodityList(stdout, base), base };
  }
);
