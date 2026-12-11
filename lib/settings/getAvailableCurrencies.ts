import { cache } from 'react';
import 'server-only';
import { commodityName } from './commodityName';
import { getBaseCurrency } from './getBaseCurrency';
import { getCommodityAliasMap } from './getCommodityDeclarations';
import { parseCommodityList } from './parseCommodityList';
import runLedger from '@/utils/runLedger';

/**
 * The journal's commodities, base first. The base is named through
 * commodityName: a base saved as an alias (`AUD`) comes back as its commodity
 * (`AU$`), so the picker offers one spelling. A base saved as the alias of a
 * commodity that needs quoting (`AUONE` for `AU-1`) stays the alias, and the
 * picker then shows both names; `AU-1` cannot be written in a posting.
 */
export const getAvailableCurrencies = cache(
  async (): Promise<{ currencies: string[]; base: string }> => {
    const [stdout, savedBase, aliasMap] = await Promise.all([
      runLedger(['commodities']),
      getBaseCurrency(),
      getCommodityAliasMap(),
    ]);
    const base = commodityName(savedBase, aliasMap);
    return { currencies: parseCommodityList(stdout, base), base };
  }
);
