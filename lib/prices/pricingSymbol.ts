import { aliasesByCommodity } from './definitions';
import { normalizeCommoditySymbol } from './symbols';

/**
 * The symbol a journal commodity is priced under: its own name when the
 * provider can read it (`$` → USD, `EUR`), else the first of its aliases that
 * it can (`commodity AU$` / `alias AUD` → AUD). An alias resolves to its
 * commodity first, so `AUD` and `AU$` both price as AUD. Null when neither the
 * commodity nor any alias is a symbol the provider knows.
 */
export const pricingSymbol = (
  raw: string,
  aliasMap: Map<string, string>
): string | null => {
  // `ledger commodities` quotes a name with digits or spaces in it.
  const unquoted = raw.trim().replace(/^"(.*)"$/, '$1');
  const commodity = aliasMap.get(unquoted) ?? unquoted;
  const own = normalizeCommoditySymbol(commodity);
  if (own) return own;
  for (const alias of aliasesByCommodity(aliasMap)[commodity] ?? []) {
    const normalized = normalizeCommoditySymbol(alias);
    if (normalized) return normalized;
  }
  return null;
};
