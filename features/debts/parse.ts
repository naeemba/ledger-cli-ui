import type { BalanceRow } from '@/lib/balance/parse';

export const RECEIVABLE_ROOT = 'Assets:Receivable';
export const PAYABLE_ROOT = 'Liabilities:Payable';

/** One ledger-computed amount a person owes or is owed, in one commodity. */
export type DebtAmount = {
  // Signed total from ledger. Only its SIGN is read (for direction) — never
  // summed or otherwise recomputed in JS.
  quantity: number;
  // The commodity ledger reports the total in, e.g. "AUD".
  commodity: string;
  // Ledger-rendered magnitude, e.g. "$ 30.00".
  amount: string;
  direction: 'owes-you' | 'you-owe';
};

export type PersonDebt = DebtAmount & {
  person: string;
  // The same balance per commodity as booked, before any base conversion. More
  // than one means a debt and its repayment were entered in different
  // currencies and never tied together.
  balances: DebtAmount[];
};

// Capture only the first account segment after the root, so nested sub-accounts
// (e.g. Assets:Receivable:Bob:Car and :Bob:Rent) collapse into one person "Bob".
// A prefix register arg then nets all of that person's sub-accounts together.
const PERSON_ACCOUNT = /^(?:Assets:Receivable|Liabilities:Payable):([^:]+)/;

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
export const directionClass = (direction: PersonDebt['direction']): string =>
  direction === 'owes-you' ? 'text-positive' : 'text-negative';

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
 * formatted `<quantity>|<commodity>|<absolute-rendered>`. Returns null for a
 * settled (zero) or empty balance. The quantity's sign — not any JS arithmetic —
 * decides direction; the net figure itself comes straight from ledger.
 */
export const parseNet = (stdout: string): DebtAmount | null => {
  const last = stdout.trim().split('\n').filter(Boolean).pop();
  if (!last) return null;
  const [quantityRaw, commodity, rendered] = last.split('|');
  const quantity = Number(quantityRaw);
  if (!Number.isFinite(quantity) || quantity === 0) return null;
  return {
    quantity,
    commodity: (commodity ?? '').trim(),
    amount: (rendered ?? '').trim(),
    direction: quantity > 0 ? 'owes-you' : 'you-owe',
  };
};

/**
 * Read a `register --group-by commodity` run in the {@link parseNet} format:
 * one blank-line-separated block per commodity, headed by its name, each
 * block's last line that commodity's running total. Settled commodities drop.
 */
export const parseBalances = (stdout: string): DebtAmount[] =>
  stdout
    .split(/\n\s*\n/)
    .map(parseNet)
    .filter((balance): balance is DebtAmount => balance !== null);
