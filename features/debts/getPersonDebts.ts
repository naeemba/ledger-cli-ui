import 'server-only';
import {
  type DebtAmount,
  PAYABLE_ROOT,
  RECEIVABLE_ROOT,
  type PersonDebt,
  netByCommodityArgs,
  parseNet,
  parseNetByCommodity,
  peopleFromBalance,
  personPatterns,
} from './parse';
import { isSafeLedgerArg } from '@/features/transactions/entry/typeForms/fixBalancePreview';
import { registerViews } from '@/features/transactions/row/registerViews';
import type { TransactionRowView } from '@/features/transactions/row/rowView';
import { parseBalanceRows } from '@/lib/balance/parse';
import runLedger from '@/utils/runLedger';

// quantity keeps the sign (direction); the third column is the absolute
// magnitude so the view can show "owes you $30" rather than "$-30".
const NET_FORMAT =
  '%(quantity(scrub(display_total)))|%(commodity(scrub(display_total)))|%(abs(scrub(display_total)))\n';

/**
 * A collapsed register whose final running total nets `patterns` into one
 * figure in `base` (ledger's math). Only the last row is formatted
 * (`--sort date --tail 1`): an earlier row values its total at that row's
 * date, when a commodity may have had no price yet, and `quantity()` throws
 * on the multi-commodity total that leaves. The last row is ledger's
 * revaluation at the latest price, the same net `balance -X` reports. Run it
 * without runLedger's `-date` sort. `--` stops option parsing so a pattern
 * can't smuggle a flag.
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

// A label check, not math: a case-variant of the base (`Kirt` for `KIRT`) is
// the same currency.
const isBase = (commodity: string, base: string): boolean =>
  commodity.localeCompare(base, undefined, { sensitivity: 'base' }) === 0;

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
export const personBalances = async (person: string): Promise<DebtAmount[]> => {
  if (!isSafeLedgerArg(person)) return [];
  return parseNetByCommodity(await runLedger(netByCommodityArgs(person)));
};

/**
 * A person's net in `base`, or `unconverted` when ledger cannot express it in
 * `base` (a commodity with no price to it): their balances as booked
 * then stand in for it, so one such person never fails the whole page.
 * `withBalances: false` skips the per-commodity run for a caller that never
 * reads `balances` (the CSV export) unless the net is unconverted.
 */
export const netForPerson = async (
  base: string,
  person: string,
  { withBalances = true } = {}
): Promise<PersonDebt | null> => {
  if (!isSafeLedgerArg(person)) return null;
  const [net, balances] = await Promise.all([
    runLedger(netArgs(base, personPatterns(person)), {
      sortByDate: false,
    }).then(
      (stdout) => {
        const parsed = parseNet(stdout);
        // A balance wholly in one unpriced commodity passes `-X` through
        // unchanged instead of throwing; it is no more a net in `base`.
        return parsed && !isBase(parsed.commodity, base)
          ? ('unconverted' as const)
          : parsed;
      },
      (error: unknown) => {
        if (String(error).includes(UNCONVERTIBLE))
          return 'unconverted' as const;
        throw error;
      }
    ),
    withBalances ? personBalances(person) : [],
  ]);
  if (net === 'unconverted') {
    return {
      person,
      unconverted: true,
      balances: withBalances ? balances : await personBalances(person),
    };
  }
  return net && { ...net, person, balances };
};

/**
 * Net debt per person across Assets:Receivable:* and Liabilities:Payable:*.
 * Ledger does every sum and the base conversion: one `balance` call finds the
 * people with an open account, then one collapsed `register` per person nets
 * their two sides. JS only groups people by name (never by amount) and reads
 * the net's sign for the direction label — no accounting math here.
 */
export const getPersonDebts = async (
  base: string,
  options: { withBalances?: boolean } = {}
): Promise<PersonDebt[]> => {
  const listing = await runLedger([
    'balance',
    '--flat',
    '--no-total',
    '-X',
    base,
    '--format',
    '%A|%T\n',
    RECEIVABLE_ROOT,
    PAYABLE_ROOT,
  ]);
  const people = peopleFromBalance(parseBalanceRows(listing));
  const debts = await Promise.all(
    people.map((person) => netForPerson(base, person, options))
  );
  return debts
    .filter((debt): debt is PersonDebt => debt !== null)
    .sort((a, b) => a.person.localeCompare(b.person));
};
