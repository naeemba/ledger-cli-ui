import {
  type Annotation,
  assertionText,
  isBalanceAssignment,
  type Posting,
} from '@/lib/transactions/posting';

/**
 * A posting as far as its balance check goes. A typed form's kept parts have
 * no amount; they count as checked lines.
 */
export type CheckedLine = Pick<Posting, 'account' | 'assertion'> & {
  amount?: string;
};

type BalanceCheck = { account: string; assertion: Annotation };

/**
 * Why a save is refused: a posting with a balance check lost its amount.
 * Written out it would be a balance assignment, which sets the balance rather
 * than checking it, and dropping the check would lose it, so the person
 * decides in Raw.
 */
export const blankedBalanceCheckMessage = (assertion: Annotation): string =>
  `This line has a balance check (${assertionText(assertion)}); give it an amount or remove the check in Raw`;

// The account is named: the line may no longer be on screen.
const checkedLineMessage = (check: BalanceCheck, advice: string): string =>
  `This line has a balance check (${check.account} ${assertionText(check.assertion)}); ${advice}`;

const movedBalanceCheckMessage = (check: BalanceCheck): string =>
  checkedLineMessage(
    check,
    'keep its account, or remove the check in Raw and save before changing or removing the line'
  );

const removedBalanceCheckMessage = (check: BalanceCheck): string =>
  checkedLineMessage(check, 'only Raw can remove it');

/** Why a type change is refused: the new type rebuilds every posting. */
export const typeChangeBalanceCheckMessage = (check: BalanceCheck): string =>
  checkedLineMessage(
    check,
    'remove the check in Raw and save before changing the type'
  );

/**
 * The balance checks of `lines`: postings that check their account after an
 * amount. A balance assignment sets the balance rather than checking it, and
 * an account the entry assigns is left to Raw.
 */
export const balanceChecks = (
  lines: readonly CheckedLine[]
): BalanceCheck[] => {
  const assigned = new Set(
    lines.filter(isBalanceAssignment).map((line) => line.account)
  );
  return lines.flatMap((line) =>
    line.assertion && !assigned.has(line.account)
      ? [{ account: line.account, assertion: line.assertion }]
      : []
  );
};

const sameAssertion = (a: Annotation, b: Annotation | undefined): boolean =>
  b !== undefined && a.amount === b.amount && a.currency === b.currency;

/**
 * Why an edit cannot be saved: it drops a balance check the entry had. Each
 * check must stay, unchanged, on a line of its account that keeps an amount.
 * Only Raw (`editedInRaw`), where the person sees every check, may remove or
 * change one, and only on a line it keeps: moving or removing a checked line
 * is refused there too. The same rule runs in the browser for instant
 * feedback and on the edit path as the authority.
 */
export const droppedBalanceCheck = (
  before: readonly CheckedLine[],
  after: readonly Posting[],
  { editedInRaw = false }: { editedInRaw?: boolean } = {}
): string | null => {
  const unmatched = [...after];
  const take = (predicate: (posting: Posting) => boolean) => {
    const index = unmatched.findIndex(predicate);
    return index === -1 ? undefined : unmatched.splice(index, 1)[0];
  };
  // Kept checks first, so a line that keeps its check is not taken as the
  // line another check was removed from.
  const missing: BalanceCheck[] = [];
  for (const check of balanceChecks(before)) {
    const kept = take(
      (posting) =>
        posting.account === check.account &&
        sameAssertion(check.assertion, posting.assertion)
    );
    if (!kept) missing.push(check);
    else if (isBalanceAssignment(kept))
      return blankedBalanceCheckMessage(check.assertion);
  }
  // Lines that had no check and are still there as they were, so they are
  // not taken for a line whose check was removed.
  for (const line of before) {
    if (line.assertion) continue;
    take(
      (posting) =>
        !posting.assertion &&
        posting.account === line.account &&
        posting.amount === line.amount
    );
  }
  for (const check of missing) {
    const line = take((posting) => posting.account === check.account);
    if (!line) return movedBalanceCheckMessage(check);
    if (!editedInRaw) return removedBalanceCheckMessage(check);
  }
  return null;
};
