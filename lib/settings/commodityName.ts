import { needsQuoting } from '@/lib/commodities/blocks';

/**
 * The name to write in a posting: an alias (`AUD`) becomes its commodity
 * (`AU$`), as ledger prints it. An alias of a commodity that needs quoting
 * (`AU-1`, `Gold Bar`, `S&P`) stays the alias: a posting is written unquoted,
 * and ledger cannot parse `AU-1 2`. A picker then lists both names.
 */
export const commodityName = (
  name: string,
  aliasMap: ReadonlyMap<string, string>
): string => {
  const commodity = aliasMap.get(name);
  return commodity && !needsQuoting(commodity) ? commodity : name;
};
