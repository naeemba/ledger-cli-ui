import type { DecimalMark } from './amountParts';
import { marketCurrency } from '@/lib/ledger/valuation';
import { commodityCode } from '@/lib/settings/isBaseCommodity';

// Not ISO currencies, so Intl does not know them. The decimals to read a
// converted total at, so a dollar coin gets cents; the 8 a new commodity's form
// opens with (defaultDecimals.ts) are for booking its network fees.
const CRYPTO_DECIMALS = new Map([
  ['BTC', 8],
  ['ETH', 8],
  ['USDT', 2],
  ['DAI', 2],
  ['TRX', 2],
]);

const ISO_CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

// `AU$`, `C$`, `US$`: every dollar has cents.
const DOLLAR_SYMBOL = /^[A-Za-z]{1,3}\$$/;

const currencyDecimals = (commodity: string): number | undefined => {
  if (DOLLAR_SYMBOL.test(commodity)) return 2;
  const code = commodityCode(commodity);
  if (!ISO_CURRENCIES.has(code)) return CRYPTO_DECIMALS.get(code);
  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency: code,
  }).resolvedOptions().maximumFractionDigits;
};

const exchangeTarget = (args: string[]): string | undefined => {
  const option = args.findIndex((arg) => arg === '-X' || arg === '--exchange');
  if (option !== -1) return args[option + 1];
  const prefix = '--exchange=';
  const long = args.find((arg) => arg.startsWith(prefix));
  if (long) return long.slice(prefix.length);
  // Reports that convert with `market()` instead of `-X`.
  return args.map(marketCurrency).find(Boolean);
};

/**
 * Journal text giving the currency `args` convert to (`-X USD`) its own
 * decimals, or null when they convert to none this knows. ledger learns a
 * commodity's decimals from the amounts booked in it, so with none booked
 * USD 1.49 prints as `USD1`.
 *
 * Read after the journal it is only a floor: a format the journal declares
 * wins, as do more decimals or another symbol placement it books. The one
 * exception: a code always gets a space, so `USD5` prints `USD 5.00`. Ungrouped,
 * because a grouped sample would add thousands separators to a journal that
 * writes none. A journal that writes `1.234,56 EUR` needs `,` for
 * `decimalMark`: ledger refuses the other mark for a commodity.
 *
 * The console's `-X` value is typed by the user and lands here in a file
 * ledger reads after the confinement guard, so only a known currency name may
 * pass: never write an unrecognised value.
 */
export const exchangeFormat = (
  args: string[],
  decimalMark: DecimalMark = '.'
): string | null => {
  const commodity = exchangeTarget(args);
  if (commodity === undefined) return null;
  const decimals = currencyDecimals(commodity);
  if (decimals === undefined) return null;
  // A space after a symbol would override a journal that writes `$5`; one that
  // writes `$ 5` keeps its own.
  const space = /\p{Sc}$/u.test(commodity) ? '' : ' ';
  const formatLine = (sampleDecimals: number) =>
    `    format ${commodity}${space}${(1000).toFixed(sampleDecimals).replace('.', decimalMark)}\n`;
  // ledger takes the mark in `1000.000` for a thousands mark, so it does not
  // refuse the wrong one; the shorter sample makes it, and lowers no decimals.
  const refusal = decimals === 3 ? formatLine(2) : '';
  return `commodity ${commodity}\n${formatLine(decimals)}${refusal}`;
};
