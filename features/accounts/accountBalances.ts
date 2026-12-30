import { ancestorPaths } from './accountTree';
import {
  HELD_ACCOUNTS,
  balanceFormat,
  parseBalanceRows,
  type BalanceRow,
} from '@/lib/balance/parse';

/**
 * Every account's balance in `base`, one row per level of the tree.
 *
 * `ledger balance` folds a parent that has no postings of its own and one
 * visible child onto the child's line: `Expenses:Fees:MovingMoney|$1.04`, and
 * no line for `Expenses:Fees`. Nothing turns that off in 3.4.1 (`--no-elide`
 * is illegal, `--empty` changes nothing), but `--depth N` cuts the chain at
 * level N and prints that level's own total. So each folded level is asked
 * for at its depth, and ledger stays the one doing the sum (CLAUDE.md): a
 * hidden zero-balance sibling can make the parent's total differ from its one
 * visible child's by a rounding step.
 */
export const loadAccountBalances = async (
  run: (args: string[]) => Promise<string>,
  base: string
): Promise<BalanceRow[]> => {
  const balance = async (extra: string[] = []) =>
    parseBalanceRows(
      await run([
        'balance',
        '--no-total',
        '-X',
        base,
        ...extra,
        '--format',
        balanceFormat(base),
      ])
    ).filter((row) => row.account !== 'Total');

  const rows = await balance(HELD_ACCOUNTS);
  const printed = new Set(rows.map((row) => row.account));
  const folded = new Set<string>();
  for (const { account } of rows) {
    for (const ancestor of ancestorPaths(account)) {
      if (!printed.has(ancestor)) folded.add(ancestor);
    }
  }

  const depths = new Set(
    [...folded].map((ancestor) => ancestor.split(':').length)
  );
  // `--empty`: at its depth a folded level whose total is zero is a zero
  // leaf, and `--depth` hides those like any other.
  const shallower = await Promise.all(
    [...depths].map((depth) => balance(['--depth', String(depth), '--empty']))
  );
  for (const row of shallower.flat()) {
    // Only the levels found missing: a `--depth` run also prints accounts
    // already in hand (and with `--empty` the zero ones), but it folds the
    // levels above its own like the first run does, hence one run per depth.
    if (folded.delete(row.account)) rows.push(row);
  }
  return rows;
};
