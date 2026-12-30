import { groupAmountInput } from '@/features/transactions/AmountInput.util';
import { parseBalanceRows, rowAmounts } from '@/lib/balance/parse';
import { quotedLedgerString } from '@/lib/ledger/valuation';

/** What a balance assignment on an account would do, as ledger reads it. */
export type FixBalancePreview = {
  /** The account's own amounts, one per commodity, unconverted. */
  now: string[];
  /** Target minus the account's own amount in the target's commodity. */
  adjustment: string | null;
  /** What sub-accounts hold in the target's commodity, when not zero. */
  children: string | null;
};

/**
 * The `balance` args that print `account`'s own amount on a row of its own
 * name — the amount a balance assignment (`Account  = X`) settles against,
 * which excludes sub-accounts. No account query: ledger folds a parent with
 * one child into the child's row (`Expenses:Fees:Bank`, never
 * `Expenses:Fees`), and a query is a regex whose escaping ledger's query
 * parser mangles (`Assets:Bank (Old)`). `--depth` at the account's own depth
 * keeps its row under its exact name, and `display_amount` (not `%T`) prints
 * its own postings without the children rolled up beneath it. `--empty`
 * keeps a row whose total is zero but whose own amount is not (a parent
 * cancelled by its sub-accounts), which `balance` would otherwise hide.
 *
 * `editedUid` is the saved entry being edited, left out because its own
 * adjustment already brings the account to its target. ledger reads no value
 * for the `:uid:` tag, so it is matched in the note, which on a posting also
 * holds the posting's comment. It must already be a uid (see `isUid`): it is
 * spliced into the expression. ledger joins this `--limit` to any other.
 */
const ownRowArgs = (account: string, editedUid?: string): string[] => [
  'balance',
  '--no-total',
  '--empty',
  '--depth',
  String(account.split(':').length),
  ...(editedUid
    ? ['--limit', `not (note =~ /:uid:[[:space:]]*${editedUid}/)`]
    : []),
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
export const ownBalanceArgs = (
  account: string,
  editedUid?: string
): string[] => [
  ...ownRowArgs(account, editedUid),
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
  currency: string,
  editedUid?: string
): string[] => {
  const unit = quotedLedgerString(currency);
  const children = 'scrub(display_total - display_amount)';
  return [
    ...ownRowArgs(account, editedUid),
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
): FixBalancePreview => {
  const read =
    inCommodityStdout === null
      ? null
      : extractInCommodity(inCommodityStdout, account);
  return {
    now: extractOwnAmounts(ownStdout, account),
    adjustment:
      inCommodityStdout === null
        ? null
        : (read?.adjustment ?? `${groupAmountInput(target)} ${unit}`),
    children: read?.children ?? null,
  };
};
