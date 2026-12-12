import {
  type Annotation,
  isBalanceAssignment,
  type Posting,
} from '@/lib/transactions/posting';
import { assertionText } from '@/lib/transactions/schema';

/**
 * A posting as far as its balance check goes. A typed form's kept parts have
 * no amount; they count as checked lines.
 */
type CheckedLine = Pick<Posting, 'account' | 'assertion'> & {
  amount?: string;
};

/**
 * Why a save is refused: a posting with a balance check lost its amount.
 * Written out it would be a balance assignment, which sets the balance rather
 * than checking it, and dropping the check would lose it, so the person
 * decides in Raw.
 */
export const blankedBalanceCheckMessage = (assertion: Annotation): string =>
  `This line has a balance check (${assertionText(assertion)}); give it an amount or remove the check in Raw`;

const checkedLineMessage = (line: CheckedLine, advice: string): string =>
  `This line has a balance check (${line.account} ${assertionText(line.assertion!)}); ${advice}`;

const movedBalanceCheckMessage = (line: CheckedLine): string =>
  checkedLineMessage(
    line,
    'keep its account, or remove the check in Raw and save before changing or removing the line'
  );

/** Why a type change is refused: the new type rebuilds every posting. */
export const typeChangeBalanceCheckMessage = (line: CheckedLine): string =>
  checkedLineMessage(
    line,
    'remove the check in Raw and save before changing the type'
  );

/**
 * The balance checks of `lines`: postings that check their account after an
 * amount. A balance assignment sets the balance rather than checking it, and
 * an account the entry assigns is left to Raw.
 */
export const balanceChecks = (lines: readonly CheckedLine[]): CheckedLine[] => {
  const assigned = new Set(
    lines.filter(isBalanceAssignment).map((line) => line.account)
  );
  return lines.filter(
    (line) => line.assertion !== undefined && !assigned.has(line.account)
  );
};

/**
 * Why an edit cannot be saved: it drops a balance check the entry had.
 * Every checked account must keep a line, and a line that keeps its check
 * must keep an amount. Removing the check itself, with the line kept, is the
 * person's own decision in Raw and goes through. The same rule runs in the
 * browser for instant feedback and on the edit path as the authority.
 */
export const droppedBalanceCheck = (
  before: readonly CheckedLine[],
  after: readonly Posting[]
): string | null => {
  for (const check of balanceChecks(before)) {
    const lines = after.filter((posting) => posting.account === check.account);
    if (lines.length === 0) return movedBalanceCheckMessage(check);
    const blanked = lines.find(isBalanceAssignment);
    if (blanked?.assertion)
      return blankedBalanceCheckMessage(blanked.assertion);
  }
  return null;
};
