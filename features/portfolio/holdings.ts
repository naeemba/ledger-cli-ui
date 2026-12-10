import { isFiatCode } from '@/lib/prices/fiat';
import { pricingSymbol } from '@/lib/prices/pricingSymbol';
import { isBaseCommodity } from '@/lib/settings/isBaseCommodity';

export type CashContext = {
  /** The currency reports are shown in. */
  base: string;
  /** The commodity the journal marks `default`, when one is. */
  journalDefault: string | null;
  /** Journal alias → its commodity (`AUD` → `AU$`). */
  aliasMap: Map<string, string>;
  /** Pricing symbol → the kind the user (or auto-classification) gave it. */
  kinds: Map<string, { kind: string }>;
};

const unquote = (raw: string): string => raw.trim().replace(/^"(.*)"$/, '$1');

/**
 * Whether a commodity, as `ledger commodities` prints it, is cash rather than
 * a holding: the base currency, the journal's default, or a fiat currency. A
 * label check, not math. A saved price mapping decides fiat when there is one
 * (a coin can share an ISO code); otherwise the ISO list does.
 */
export const isCashCommodity = (raw: string, context: CashContext): boolean => {
  const resolve = (name: string) => context.aliasMap.get(name) ?? name;
  const name = resolve(unquote(raw));
  const isSame = (other: string | null) =>
    other !== null && isBaseCommodity(name, resolve(other));
  if (isSame(context.base) || isSame(context.journalDefault)) return true;
  const symbol = pricingSymbol(raw, context.aliasMap);
  if (symbol === null) return false;
  const mapping = context.kinds.get(symbol);
  return mapping ? mapping.kind === 'fiat' : isFiatCode(symbol);
};

/**
 * The query and limit that select the portfolio: every asset posting in a
 * commodity that is not cash. ledger applies the limit per posting, so an
 * exchange account holding USDT and USD shows only its USDT. The `commodity`
 * value ledger compares is the unquoted, alias-resolved name.
 */
export const holdingsArgs = (
  commodities: string[],
  context: CashContext
): string[] => {
  const cash = commodities.filter((raw) => isCashCommodity(raw, context));
  const args = ['^Assets'];
  if (cash.length > 0) {
    const limit = cash.map((raw) => `commodity != "${unquote(raw)}"`);
    args.push('--limit', limit.join(' and '));
  }
  return args;
};
