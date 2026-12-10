import type { CommoditySuggestion } from './types';

/**
 * Whether a journal symbol fits what is typed. The server search and the
 * picker's own narrowing both use this, so the rows shown before the search
 * answers are the rows it will answer with.
 */
export const symbolMatches = (symbol: string, query: string): boolean =>
  symbol.toUpperCase().includes(query.trim().toUpperCase());

type CommodityNames = Pick<CommoditySuggestion, 'symbol' | 'aliases'>;

/** A journal commodity's own name, then its aliases. */
export const commodityNames = ({
  symbol,
  aliases = [],
}: CommodityNames): string[] => [symbol, ...aliases];

/** Whether a journal commodity, by its own name or an alias, fits what is typed. */
export const commodityMatches = (
  commodity: CommodityNames,
  query: string
): boolean =>
  commodityNames(commodity).some((name) => symbolMatches(name, query));
