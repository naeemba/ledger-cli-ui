import 'server-only';
import {
  NET_AMOUNT_FIELD,
  type OpenBalance,
  PAYABLE_ROOT,
  RECEIVABLE_ROOT,
  type PersonDebt,
  netByCommodityArgs,
  parseNet,
  parseNetByCommodity,
  peopleFromBalance,
  personPatterns,
} from './parse';
import { registerViews } from '@/features/transactions/row/registerViews';
import type { TransactionRowView } from '@/features/transactions/row/rowView';
import { parseBalanceRows } from '@/lib/balance/parse';
import { isBaseCommodity } from '@/lib/settings/isBaseCommodity';
import { isSafeLedgerArg } from '@/utils/isSafeLedgerArg';
import runLedger from '@/utils/runLedger';

// The sign gives the direction; the third column is the absolute magnitude so
// the view can show "owes you $30" rather than "$-30". Compared, not read with
// `quantity()`: that rounds a conversion to its price's decimals, so KIRT 40000
// at `USD 100000 KIRT` (USD 0.40) would give 0.
const NET_FORMAT = `%(scrub(display_total) > 0 ? 1 : (scrub(display_total) < 0 ? -1 : 0))|%(commodity(scrub(display_total)))|${NET_AMOUNT_FIELD}\n`;

/**
 * A collapsed register whose final running total nets `patterns` into one
 * figure in `base` (ledger's math). Only the last row is formatted
 * (`--sort date --tail 1`): an earlier row values its total at that row's
 * date, when a commodity may have had no price yet, and `commodity()` throws
 * on the multi-commodity total that leaves. The last row is ledger's
 * revaluation at the latest price, the same net `balance -X` reports.
 * `--empty` keeps that row when its own amount shows as zero. Run it without
 * runLedger's `-date` sort. `--` stops option parsing so a pattern can't
 * smuggle a flag.
 */
export const netArgs = (
  base: string,
  patterns: string[],
  format = NET_FORMAT
): string[] => [
  'register',
  '-X',
  base,
  '--collapse',
  '--empty',
  '--sort',
  'date',
  '--tail',
  '1',
  '--format',
  format,
  '--',
  ...patterns,
];

// ledger's error when a total holds a commodity with no price to `base`.
const UNCONVERTIBLE = 'Cannot convert a balance with multiple commodities';

/**
 * Every transaction touching a person's two accounts, newest first, converted
 * to `base`, with ledger's revaluation rows kept in place (parseAccountRegister
 * flags them `generated` so they render greyed out). Dropping them
 * (`--no-revalued`) would end the running total at the last transaction's
 * prices while `netForPerson` still reports today's — the same page showing
 * two different debts. `--` stops option parsing so a person name can't
 * smuggle a flag.
 */
export const personRegister = async (
  base: string,
  person: string
): Promise<TransactionRowView[]> => {
  if (!isSafeLedgerArg(person)) return [];
  return registerViews(['-X', base, '--', ...personPatterns(person)]);
};

/** A person's balance per commodity as booked — no `-X`, so AUD stays AUD. */
export const personBalances = async (
  person: string
): Promise<OpenBalance[]> => {
  if (!isSafeLedgerArg(person)) return [];
  return parseNetByCommodity(await runLedger(netByCommodityArgs(person)));
};

/**
 * What a person owes or is owed, or null once they are settled. Settled is read
 * from their balances as booked, never from the converted net, which can be
 * zero while a debt is open. The net is in `base`; where there is none to show
 * (see `noNet`) the balances stand in for it, so one such person never fails
 * the whole page.
 */
export const netForPerson = async (
  base: string,
  person: string
): Promise<PersonDebt | null> => {
  if (!isSafeLedgerArg(person)) return null;
  const [net, balances] = await Promise.all([
    runLedger(netArgs(base, personPatterns(person)), {
      sortByDate: false,
    }).then(parseNet, (error: unknown) => {
      if (String(error).includes(UNCONVERTIBLE)) return 'unconverted' as const;
      throw error;
    }),
    personBalances(person),
  ]);
  if (balances.length === 0) return null;
  if (net === null) return { person, balances, noNet: 'cancels-out' };
  // A balance wholly in one unpriced commodity passes `-X` through unchanged
  // instead of throwing; it is no more a net in `base`.
  if (net === 'unconverted' || !isBaseCommodity(net.commodity, base)) {
    return { person, balances, noNet: 'unconverted' };
  }
  return { ...net, person, balances };
};

/**
 * Everyone with an open balance across Assets:Receivable:* and
 * Liabilities:Payable:*. Ledger does every sum and the base conversion; JS only
 * groups people by name (never by amount) — no accounting math here.
 */
export const getPersonDebts = async (base: string): Promise<PersonDebt[]> => {
  const listing = (exchange: string[]) =>
    runLedger([
      'balance',
      '--flat',
      '--no-total',
      ...exchange,
      '--format',
      '%A|%T\n',
      RECEIVABLE_ROOT,
      PAYABLE_ROOT,
    ]).then(parseBalanceRows);
  // `balance` leaves out an account that shows as zero, so each listing misses
  // people the other finds: converted, currencies that cancel out at today's
  // price; as booked, a holding under its commodity's display precision that is
  // still worth something (BTC 0.001 shown as BTC 0.00).
  const listings = await Promise.all([listing([]), listing(['-X', base])]);
  const debts = await Promise.all(
    peopleFromBalance(listings.flat()).map((person) =>
      netForPerson(base, person)
    )
  );
  return debts
    .filter((debt): debt is PersonDebt => debt !== null)
    .sort((a, b) => a.person.localeCompare(b.person));
};
