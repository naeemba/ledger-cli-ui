/** A posting annotation: a total-cost (`@@`) or a balance assertion (`=`). */
export type Annotation = { amount: string; currency: string };

export type Posting = {
  account: string;
  amount: string;
  currency: string;
  cost?: Annotation;
  assertion?: Annotation;
  /**
   * The posting's own comment lines ('\n'-joined), inline or on the lines
   * below it: ledger attaches them, and their tags, to this posting.
   */
  comment?: string;
};

/**
 * A commodity-less amount ("10"). ledger keeps it on a line of its own, apart
 * from every commodity total (Safe to Spend, Net Worth).
 */
export const isBare = (p: Pick<Posting, 'amount' | 'currency'>): boolean =>
  p.amount.trim() !== '' && p.currency.trim() === '';

/**
 * A balance assignment (`Account  = 10 USD`, no amount): ledger sets the
 * posting's amount to whatever brings the balance there.
 */
/** A balance assertion as the journal writes it: `= USD 100`. */
export const assertionText = (assertion: Annotation): string =>
  `= ${assertion.currency} ${assertion.amount}`;

export const isBalanceAssignment = (
  p: Pick<Posting, 'assertion'> & { amount?: string }
): boolean => p.assertion !== undefined && p.amount?.trim() === '';

/**
 * A balance assertion describes the balance on its entry's date, so an entry
 * built from another one (a duplicate, a template) drops it. The exception is
 * a Fix balance entry, where no posting has an amount and the assertion is
 * what sets one. When any posting has an amount, an empty line just takes the
 * rest; an assertion left on it would force that line to reach the old
 * balance on the new date, which almost never balances the entry.
 */
export const withoutDatedAssertions = <P extends Posting>(
  postings: readonly P[]
): P[] => {
  const isFixBalance = postings.every(
    (posting) => posting.amount.trim() === ''
  );
  if (isFixBalance) return [...postings];
  return postings.map(({ assertion: _dropped, ...posting }) => posting as P);
};

const annotationsMatch = (left?: Annotation, right?: Annotation): boolean =>
  (left?.amount ?? '') === (right?.amount ?? '') &&
  (left?.currency ?? '') === (right?.currency ?? '');

/** Whether two entries have the same lines, in the same order. */
export const postingsMatch = (
  left: readonly Posting[],
  right: readonly Posting[]
): boolean =>
  left.length === right.length &&
  left.every((posting, index) => {
    const other = right[index];
    return (
      posting.account === other.account &&
      posting.amount === other.amount &&
      // An amount-less posting has no meaningful currency — ledger fills the
      // amount on parse, and the edit loader stamps the default currency onto
      // it — so only compare currencies when an amount is present.
      (posting.amount === '' || posting.currency === other.currency) &&
      annotationsMatch(posting.cost, other.cost) &&
      annotationsMatch(posting.assertion, other.assertion) &&
      (posting.comment ?? '') === (other.comment ?? '')
    );
  });
