import { computeBalance } from '@/lib/transactions/balance';
import { type Posting, postingsMatch } from '@/lib/transactions/posting';

const isBlank = (posting: Posting): boolean => posting.amount.trim() === '';

/**
 * Whether two lines differ only in that one leaves its amount for ledger to
 * fill. Never with a cost, nor with a balance check: a check on a blank line is
 * a balance assignment, which sets the amount instead of checking it.
 */
const differByBlankAmount = (left: Posting, right: Posting): boolean =>
  isBlank(left) !== isBlank(right) &&
  [left, right].every(({ cost, assertion }) => !cost && !assertion) &&
  postingsMatch([{ ...left, amount: '' }], [{ ...right, amount: '' }]);

/**
 * Where each line of `original` is in `compiled`, or null when a line has no
 * twin there. One line may pair with a blank twin: with every other line equal,
 * an entry that balances can only have the figure ledger fills in.
 */
const pairLines = (
  original: readonly Posting[],
  compiled: readonly Posting[]
): number[] | null => {
  if (original.length !== compiled.length) return null;
  const positions: number[] = [];
  for (const line of original) {
    positions.push(
      compiled.findIndex(
        (other, index) =>
          !positions.includes(index) && postingsMatch([line], [other])
      )
    );
  }
  const unpaired = positions.indexOf(-1);
  if (unpaired === -1) return positions;
  if (positions.lastIndexOf(-1) !== unpaired) return null;

  const remaining = compiled.findIndex(
    (_, index) => !positions.includes(index)
  );
  if (!differByBlankAmount(original[unpaired], compiled[remaining]))
    return null;
  const written = isBlank(original[unpaired]) ? compiled : original;
  if (computeBalance(written).kind !== 'balanced') return null;
  positions[unpaired] = remaining;
  return positions;
};

/**
 * ledger evaluates balance checks from the top of an entry down, so lines on
 * one account, and any line beside a checked one, must keep their order.
 */
const orderMatters = (left: Posting, right: Posting): boolean =>
  left.account === right.account ||
  Boolean(left.assertion) ||
  Boolean(right.assertion);

/**
 * Whether `compiled` says what `original` does: the same lines with their
 * amounts, costs, balance checks and comments. Lines may change places where
 * ledger does not care, and one amount may go from blank to written or back.
 */
export const isSameEntry = (
  original: readonly Posting[],
  compiled: readonly Posting[]
): boolean => {
  const positions = pairLines(original, compiled);
  if (!positions) return false;
  return original.every((line, index) =>
    original
      .slice(0, index)
      .every(
        (earlier, earlierIndex) =>
          !orderMatters(earlier, line) ||
          positions[earlierIndex] < positions[index]
      )
  );
};
