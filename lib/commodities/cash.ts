import { unquote } from '@/lib/commodities/blocks';
import { isFiatCode } from '@/lib/prices/fiat';
import { pricingSymbol } from '@/lib/prices/pricingSymbol';
import { isBaseCommodity } from '@/lib/settings/isBaseCommodity';

export type CashContext = {
  /** The commodity the journal marks `default`, when one is. */
  journalDefault: string | null;
  /** Journal alias → its commodity (`AUD` → `AU$`). */
  aliasMap: Map<string, string>;
  /** Pricing symbol → the kind the user (or auto-classification) gave it. */
  kinds: Map<string, { kind: string }>;
};

/**
 * Whether a commodity, as `ledger commodities` prints it, is cash rather than
 * a holding: the journal's default or a fiat currency. A label check, not
 * math. A saved price mapping decides fiat when there is one (a coin can share
 * an ISO code); otherwise the ISO list does. The display currency is not
 * consulted: viewing the portfolio in BTC must not hide the BTC.
 */
export const isCashCommodity = (raw: string, context: CashContext): boolean => {
  const resolve = (name: string) => context.aliasMap.get(name) ?? name;
  const name = resolve(unquote(raw.trim()));
  const { journalDefault } = context;
  if (journalDefault && isBaseCommodity(name, resolve(journalDefault)))
    return true;
  const symbol = pricingSymbol(raw, context.aliasMap);
  if (symbol === null) return false;
  const mapping = context.kinds.get(symbol);
  return mapping ? mapping.kind === 'fiat' : isFiatCode(symbol);
};

/**
 * The `--limit` that keeps only postings in a cash commodity, matched by the
 * unquoted, alias-resolved name ledger's `commodity` value compares. With
 * nothing cash, `false` keeps no posting.
 */
const cashLimit = (commodities: string[], context: CashContext): string =>
  commodities
    .filter((raw) => isCashCommodity(raw, context))
    .map((raw) => `commodity == "${unquote(raw.trim())}"`)
    .join(' or ') || 'false';

/**
 * The query and limit that select the portfolio: every asset posting in a
 * commodity that is not cash. ledger applies the limit per posting, so an
 * exchange account holding USDT and USD shows only its USDT.
 */
export const holdingsArgs = (
  commodities: string[],
  context: CashContext
): string[] => [
  '^Assets',
  '--limit',
  `not (${cashLimit(commodities, context)})`,
];

/**
 * Every asset posting in a cash commodity outside `illiquidPrefix`, the
 * account root whose cash cannot be spent (brokerage cash, a pension, a term
 * deposit). Its cash commodity test is {@link holdingsArgs}' complement, so
 * Safe to Spend and Portfolio split commodities the same way; cash under the
 * prefix is in neither.
 */
export const cashArgs = (
  commodities: string[],
  context: CashContext,
  illiquidPrefix: string
): string[] => [
  '^Assets',
  'and',
  'not',
  `^${illiquidPrefix}`,
  '--limit',
  cashLimit(commodities, context),
];
