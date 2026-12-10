import { cache } from 'react';
import 'server-only';
import { getBaseCurrency, getDefaultCurrency } from './getBaseCurrency';
import { parseCommodityList } from './parseCommodityList';
import runLedger from '@/utils/runLedger';

export const getAvailableCurrencies = cache(
  async (): Promise<{ currencies: string[]; base: string }> => {
    const [stdout, base, defaultCurrency] = await Promise.all([
      runLedger(['commodities']),
      getBaseCurrency(),
      getDefaultCurrency(),
    ]);
    // The default is listed as if ledger had named it: a journal with no
    // postings in it (USD, out of the box) must still offer the way back to it
    // after a session override moves the base elsewhere.
    return {
      currencies: parseCommodityList(`${stdout}\n${defaultCurrency}`, base),
      base,
    };
  }
);
