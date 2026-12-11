import type { CommodityDeclarations } from './journalDeclarations';
import type { KnownPrice } from './knownPrices';
import { commodityIdentity } from './pricingSymbol';
import { unquote } from '@/lib/commodities/blocks';

/** Every file whose `commodity` block sets the `nomarket` flag. */
export type NomarketDeclaration = { files: string[] };

type Declarations = Pick<CommodityDeclarations, 'aliasMap' | 'nomarket'>;

/**
 * Where the journal declares `symbol` (named as `ledger commodities` prints it,
 * or by an alias) `nomarket`, or undefined when it does not. ledger 3.4.1's
 * `prices` report skips such a commodity, though `-X` still values it, so it
 * has no price date or history.
 *
 * `files` lists every file with a block that sets the flag, each once: the
 * Currencies page has a row per block, and ledger keeps the flag while any one
 * of them still sets it.
 */
export const nomarketDeclaration = (
  symbol: string,
  { aliasMap, nomarket }: Declarations
): NomarketDeclaration | undefined => {
  const identity = (name: string) =>
    commodityIdentity(unquote(name.trim()), aliasMap);
  const target = identity(symbol);
  const files = nomarket
    .filter((marked) => identity(marked.symbol) === target)
    .map((marked) => marked.file);
  if (files.length === 0) return undefined;
  return { files: [...new Set(files)] };
};

/** Marks a dateless, non-base row of a `nomarket` commodity as such. */
export const markNomarket = (
  rows: KnownPrice[],
  declarations: Declarations
): KnownPrice[] =>
  rows.map((row) => {
    if (row.date !== null || row.source === 'base') return row;
    const declared = nomarketDeclaration(row.symbol, declarations);
    return declared ? { ...row, source: 'nomarket', nomarket: declared } : row;
  });
