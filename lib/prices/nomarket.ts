import type { CommodityDeclarations } from './journalDeclarations';
import type { KnownPrice } from './knownPrices';
import { commodityIdentity } from './pricingSymbol';
import { unquote } from '@/lib/commodities/blocks';

/**
 * Whether the journal declares `symbol` (named as `ledger commodities` prints
 * it, or by an alias) `nomarket`. ledger 3.4.1's `prices` report skips such a
 * commodity, though `-X` still values it, so it has no price date or history.
 */
export const isNomarket = (
  symbol: string,
  { aliasMap, nomarket }: Pick<CommodityDeclarations, 'aliasMap' | 'nomarket'>
): boolean => {
  const identity = (name: string) =>
    commodityIdentity(unquote(name.trim()), aliasMap);
  const target = identity(symbol);
  return nomarket.some((marked) => identity(marked) === target);
};

/** Marks a dateless, non-base row of a `nomarket` commodity as such. */
export const markNomarket = (
  rows: KnownPrice[],
  declarations: Pick<CommodityDeclarations, 'aliasMap' | 'nomarket'>
): KnownPrice[] =>
  rows.map((row) =>
    row.date === null &&
    row.source !== 'base' &&
    isNomarket(row.symbol, declarations)
      ? { ...row, source: 'nomarket' }
      : row
  );
