import { needsQuoting } from '@/lib/commodities/blocks';

/**
 * `name` as ledger prints it: an alias (`AUD`) becomes its commodity (`AU$`).
 * An alias of a commodity that needs quoting (`AU-1`, `Gold Bar`) stays the
 * alias: a posting is written unquoted, and ledger cannot parse `AU-1 2`.
 */
export const commodityName = (
  name: string,
  aliasMap: ReadonlyMap<string, string>
): string => {
  const commodity = aliasMap.get(name);
  return commodity && !needsQuoting(commodity) ? commodity : name;
};
