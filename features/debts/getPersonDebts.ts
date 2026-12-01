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
export const NET_FORMAT =
  '%(quantity(scrub(display_total)))|%(commodity(scrub(display_total)))|%(abs(scrub(display_total)))\n';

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
 * `withBalances: false` skips the per-commodity run for a caller that never
 * reads `balances` (the CSV export), saving one ledger process per person.
 */
export const netForPerson = async (
  base: string,
  person: string,
  { withBalances = true } = {}
): Promise<PersonDebt | null> => {
  if (!isSafeLedgerArg(person)) return null;
  // A collapsed register's final running total nets the two accounts into one
  // figure (ledger's math, base-converted). `--` stops option parsing so a
  // person name can't smuggle a flag.
  const [stdout, balances] = await Promise.all([
    runLedger([
      'register',
      '-X',
      base,
      '--collapse',
      '--format',
      NET_FORMAT,
      '--',
      ...personPatterns(person),
    ]),
    withBalances ? personBalances(person) : [],
  ]);
  const net = parseNet(stdout);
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
