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
export const isBalanceAssignment = (p: Posting): boolean =>
  p.assertion !== undefined && p.amount.trim() === '';
