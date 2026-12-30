import {
  FIELD_SEPARATOR,
  RECORD_SEPARATOR,
} from '@/features/transactions/row/registerRows';
import { type BalanceRow, displayedQuantity } from '@/lib/balance/parse';

export const RECEIVABLE_ROOT = 'Assets:Receivable';
export const PAYABLE_ROOT = 'Liabilities:Payable';

/** One ledger-computed amount a person owes or is owed, in one commodity. */
export type DebtAmount = {
  // The commodity ledger reports the total in, e.g. "AUD".
  commodity: string;
  // Ledger-rendered magnitude, e.g. "$ 30.00"; see NET_AMOUNT_FIELD.
  amount: string;
  direction: 'owes-you' | 'you-owe';
};

/** One commodity a person's debt is held in, as booked. */
export type OpenBalance = DebtAmount & {
  // Signed total from ledger. Only its SIGN is read (for direction) — never
  // summed or otherwise recomputed in JS.
  quantity: number;
  // The size of the balance at its commodity's display precision, ungrouped,
  // e.g. "3000". "0" for a leftover too small to show, whose digits only
  // `amount` carries.
  magnitude: string;
};

export type PersonDebt = {
  person: string;
  // The same balance per commodity as booked, before any base conversion. More
  // than one means a debt and its repayment were entered in different
  // currencies and never tied together.
  balances: DebtAmount[];
} & (
  | DebtAmount
  // There is no net to show, only `balances`: ledger could not convert one of
  // them to the base currency (no price to it), or they convert to exactly
  // zero together (KIRT 100,000 owed to you beside USD 1 you owe).
  | { noNet: 'unconverted' | 'cancels-out' }
);

// Capture only the first account segment after the root, so nested sub-accounts
// (e.g. Assets:Receivable:Bob:Car and :Bob:Rent) collapse into one person "Bob".
// A prefix register arg then nets all of that person's sub-accounts together.
const PERSON_ACCOUNT = /^(?:Assets:Receivable|Liabilities:Payable):([^:]+)/;

/** Whether `account` is one of a person's debt accounts. */
export const isPersonAccount = (account: string): boolean =>
  PERSON_ACCOUNT.test(account);

// Ledger treats a register account argument as an UNANCHORED regex, so a bare
// `Root:Bob` also matches `Root:Bobby`, and metacharacters in a name are live
// (`A.C` matches `AXC`). Two things guard against that leak:
//
//  1. Escape the name's regex metacharacters. Ledger un-escapes the arg ONCE
//     before its regex engine sees it, so a single `\` becomes a wildcard again
//     — the escape must be a DOUBLE backslash to survive as a literal.
//  2. Anchor with two patterns per root: `Root:name$` (the exact account) and
//     `Root:name:` (its sub-accounts). Ledger's `(:|$)` alternation over-matches
//     here (the `$` branch leaks siblings), so the two-pattern form is required.
const escapeLedgerRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\\\$&');

/** Text color for a debt direction — money owed to you reads positive. */
export const directionClass = (direction: DebtAmount['direction']): string =>
  direction === 'owes-you' ? 'text-positive' : 'text-negative';

/** Words for a debt direction, as every debts view and export prints it. */
export const directionLabel = (direction: DebtAmount['direction']): string =>
  direction === 'owes-you' ? 'owes you' : 'you owe';

/** Two anchored register patterns matching exactly one person's account tree. */
export const personAccountPatterns = (
  root: string,
  person: string
): [string, string] => {
  const name = `${root}:${escapeLedgerRegex(person)}`;
  return [`${name}$`, `${name}:`];
};

/** Both sides of one person's ledger: what they owe and what you owe them. */
export const personPatterns = (person: string): string[] => [
  ...personAccountPatterns(RECEIVABLE_ROOT, person),
  ...personAccountPatterns(PAYABLE_ROOT, person),
];

/** Distinct person names holding any receivable/payable account. */
export const peopleFromBalance = (rows: BalanceRow[]): string[] => {
  const people = new Set<string>();
  for (const row of rows) {
    const match = row.account.match(PERSON_ACCOUNT);
    if (match) people.add(match[1].trim());
  }
  return [...people];
};

/**
 * Read the final running-total line of a person's collapsed register net,
 * formatted `<sign>|<commodity>|<absolute-rendered>`. Returns null for a zero
 * or empty net, which after a conversion does not mean settled: balances in
 * two currencies can cancel out. Sign and figure both come from ledger.
 */
export const parseNet = (stdout: string): DebtAmount | null => {
  const last = stdout.trim().split('\n').filter(Boolean).pop();
  if (!last) return null;
  const [signText, commodity, rendered] = last.split('|');
  const sign = Number(signText);
  if (!sign) return null;
  return {
    commodity: (commodity ?? '').trim(),
    amount: (rendered ?? '').trim(),
    direction: sign > 0 ? 'owes-you' : 'you-owe',
  };
};

// `abs(scrub(...))`, not `scrub(abs(...))`: a cross-currency repayment books a
// lot on the person's account, and `abs` before `scrub` would take each lot's
// magnitude before merging them (AUD -350 and a +100 lot read 450, not 250).
const NET_MAGNITUDE = 'abs(scrub(display_total))';

/**
 * A format field for the size of a net as the reader sees it. A settled net is
 * dropped by the parsers, so one that ledger shows as 0.00 is a real leftover:
 * it prints its hidden digits (`USD 0.00333333`) rather than a debt of nothing.
 * The factor adds decimals: a whole-number amount converted at a whole-number
 * price has none for `unrounded` to show, and KIRT 100 at `USD 100000 KIRT`
 * would read USD 0.00.
 */
export const NET_AMOUNT_FIELD = `%(${displayedQuantity(NET_MAGNITUDE)} == 0 ? unrounded(${NET_MAGNITUDE} * 1.00000000) : ${NET_MAGNITUDE})`;

/**
 * One person's net per commodity, as booked (no `-X`). `quantity()` can't read
 * a multi-commodity total, so ledger groups by commodity: a bare header line
 * per group, then its last collapsed row (`--tail` counts per group), whose
 * running total is that commodity's net. The key is the posting's own
 * commodity: a total that nets to zero renders with none, which would leave a
 * settled commodity's last non-zero row standing as its net. `--empty` keeps a
 * row whose own amount shows as zero: without it, a last posting that small is
 * skipped and `--tail 1` ends on the total before it.
 * `side` lets a caller flip the sign (`--amount -amount` reads it from the
 * other person's side). `--` stops option parsing so a person name can't
 * smuggle a flag.
 */
export const netByCommodityArgs = (
  person: string,
  side: string[] = []
): string[] => [
  'register',
  ...side,
  '--group-by',
  'commodity',
  '--collapse',
  '--empty',
  '--tail',
  '1',
  '--format',
  `${RECORD_SEPARATOR}%(quantity(scrub(display_total)))${FIELD_SEPARATOR}%(commodity)${FIELD_SEPARATOR}${NET_AMOUNT_FIELD}${FIELD_SEPARATOR}%${displayedQuantity(NET_MAGNITUDE)}\n`,
  '--',
  ...personPatterns(person),
];

/**
 * One balance per row, reading only the sign of ledger's quantity. A zero net
 * is a settled commodity and is dropped, and so is a quantity that is not a
 * number rather than guess its direction.
 */
export const parseNetByCommodity = (stdout: string): OpenBalance[] => {
  const balances: OpenBalance[] = [];
  for (const record of stdout.split(RECORD_SEPARATOR)) {
    // A group header follows the previous row on its own line; keep line one.
    const [quantityText, commodity, amount, magnitude] = (
      record.split('\n')[0] ?? ''
    ).split(FIELD_SEPARATOR);
    if (magnitude === undefined) continue;
    const quantity = Number(quantityText);
    balances.push({
      quantity,
      commodity: commodity.trim(),
      amount: amount.trim(),
      magnitude: magnitude.trim(),
      direction: quantity > 0 ? 'owes-you' : 'you-owe',
    });
  }
  return balances.filter(
    ({ quantity }) => Number.isFinite(quantity) && quantity !== 0
  );
};

/**
 * Whether one person's debt is settled: every currency, as booked, is back to
 * zero. Takes the balances `parseNetByCommodity` returns, never a converted net
 * or a net over several people: both can be zero while a debt is open. A
 * leftover too small to show at its currency's precision still counts as open.
 */
export const isSettled = (balances: OpenBalance[]): boolean =>
  balances.length === 0;
