import type { CommodityDeclarations } from './journalDeclarations';
import type { KnownPrice } from './knownPrices';
import { commodityIdentity } from './pricingSymbol';
import { unquote } from '@/lib/commodities/blocks';
import { DEFINITIONS_NAME } from '@/lib/journal/layout';

/** Where the `nomarket` flag lives; see nomarketDeclaration for `file`. */
export type NomarketDeclaration = { file: string | null };

type Declarations = Pick<CommodityDeclarations, 'aliasMap' | 'nomarket'>;

/**
 * Where the journal declares `symbol` (named as `ledger commodities` prints it,
 * or by an alias) `nomarket`, or undefined when it does not. ledger 3.4.1's
 * `prices` report skips such a commodity, though `-X` still values it, so it
 * has no price date or history.
 *
 * `file` is the file to hand-edit, or null when the only block that sets the
 * flag is in definitions.ledger, which the Currencies page edits. A block
 * elsewhere wins: unticking the Currencies one would leave ledger's flag set.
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
  return { file: files.find((file) => file !== DEFINITIONS_NAME) ?? null };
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
