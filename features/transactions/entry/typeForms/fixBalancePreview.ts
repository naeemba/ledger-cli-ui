import { groupAmountInput } from '@/features/transactions/AmountInput.util';
import type { LedgerAmount } from '@/lib/balance/ledgerAmounts';
import { parseBalanceRows, rowAmounts } from '@/lib/balance/parse';
import { NOT_TYPED } from '@/lib/balance/unbookable';
import { quotedLedgerString } from '@/lib/ledger/valuation';

/** What a balance assignment on an account would do, as ledger reads it. */
export type FixBalancePreview = {
  /** The account's own amounts ahead of the fix, one per commodity, unconverted. */
  before: string[];
  /** Target minus the account's own amount in the target's commodity. */
  adjustment: string | null;
  /** What sub-accounts hold in the target's commodity, when not zero. */
  children: string | null;
  /** The adjustment when it is too small for ledger to book, else null. */
  unbookable: LedgerAmount | null;
};

/**
 * The `balance` args that print `account`'s own amount on a row of its own
 * name — the amount a balance assignment (`Account  = X`) settles against,
 * which excludes sub-accounts. No account query: ledger folds a parent with
 * one child into the child's row (`Expenses:Fees:Bank`, never
 * `Expenses:Fees`). `--depth` at the account's own depth keeps its row under
 * its exact name, and `display_amount` (not `%T`) prints its own postings
 * without the children rolled up beneath it. `--empty` keeps a row whose total
 * is zero but whose own amount is not (a parent cancelled by its
 * sub-accounts), which `balance` would otherwise hide. `--real` leaves out
 * virtual postings, as a balance assignment does.
 */
const ownRowArgs = (account: string): string[] => [
  'balance',
  '--no-total',
  '--empty',
  '--real',
  '--depth',
  String(account.split(':').length),
  '--limit',
  NOT_TYPED,
];

/**
 * `scrub` merges the lots an exchange (`@@`) leaves, as `%T` does by itself.
 * Unscrubbed, `5 KIRT {1 USDT}` beside `-3 KIRT` prints as two amounts, and
 * `2 KIRT` less them is a balance over several lines, not an adjustment.
 */
const OWN_AMOUNT = 'scrub(display_amount)';

/**
 * The account's own amounts in every commodity it holds, unconverted: a
 * balance assignment changes one commodity and leaves the others alone, so
 * a `-X` total would show a figure the assignment never touches.
 */
export const ownBalanceArgs = (account: string): string[] => [
  ...ownRowArgs(account),
  '--format',
  `%A|%(${OWN_AMOUNT})\n`,
];

/**
 * Only the postings in `currency` (an alias resolves: `AUD` matches `AU$`),
 * then per row `<account>|<target - own>|<children>`: the adjustment ledger
 * would book, and the sub-accounts' total (`display_total` less the row's own
 * `display_amount`), empty when zero. `target` must already be a plain
 * decimal (see {@link isPlainDecimal}): it is spliced into the expression.
 */
export const inCommodityArgs = (
  account: string,
  target: string,
  currency: string
): string[] => {
  const unit = quotedLedgerString(currency);
  const children = 'scrub(display_total - display_amount)';
  return [
    ...ownRowArgs(account),
    '--limit',
    `commodity == commodity({1 ${unit}})`,
    '--format',
    `%A|%({${target} ${unit}} - ${OWN_AMOUNT})|%(${children} ? ${children} : "")\n`,
  ];
};

/** A number ledger reads as an amount literal, and nothing else. */
export const isPlainDecimal = (raw: string): boolean =>
  /^-?\d+(\.\d+)?$/.test(raw);

/** The account's own amounts from {@link ownBalanceArgs}' output. */
export const extractOwnAmounts = (
  stdout: string,
  account: string
): string[] => {
  const row = parseBalanceRows(stdout).find((r) => r.account === account);
  return row ? rowAmounts(row) : ['0'];
};

/**
 * The adjustment and children's total from {@link inCommodityArgs}' output.
 * No row means neither the account nor its children hold that commodity, so
 * the adjustment is the target itself.
 */
export const extractInCommodity = (
  stdout: string,
  account: string
): { adjustment: string; children: string | null } | null => {
  const fields = stdout
    .split('\n')
    .map((line) => line.split('|'))
    .find((f) => f.length === 3 && f[0] === account);
  if (!fields) return null;
  return { adjustment: fields[1].trim(), children: fields[2].trim() || null };
};

/**
 * The preview from {@link ownBalanceArgs}' output and, when there is a target
 * to aim at, {@link inCommodityArgs}' output (`null` when there is none). An
 * account holding none of the target commodity has no row to read, so the
 * adjustment is the target itself, shown with the unit as typed, so an alias
 * (`AUD` for `AU$`) is not resolved to ledger's canonical spelling here.
 */
export const previewFrom = (
  ownStdout: string,
  inCommodityStdout: string | null,
  account: string,
  target: string,
  unit: string
): Omit<FixBalancePreview, 'unbookable'> => {
  const read =
    inCommodityStdout === null
      ? null
      : extractInCommodity(inCommodityStdout, account);
  return {
    before: extractOwnAmounts(ownStdout, account),
    adjustment:
      inCommodityStdout === null
        ? null
        : (read?.adjustment ?? `${groupAmountInput(target)} ${unit}`),
    children: read?.children ?? null,
  };
};
