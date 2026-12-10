import { aliasesByCommodity } from './definitions';
import { normalizeCommoditySymbol } from './symbols';

/**
 * The symbol a journal commodity is priced under: its own name when it is a
 * plain alphanumeric symbol (`$` → USD, `EUR`), else the first of its aliases
 * that is (`commodity AU$` / `alias AUD` → AUD). An alias resolves to its
 * commodity first, so `AUD` and `AU$` both price as AUD. Null when neither the
 * commodity nor any alias normalizes to such a symbol. A word-shaped name the
 * provider does not list (`commodity Toman` / `alias IRT`) still wins over its
 * alias.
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
