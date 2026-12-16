import { parseBlock } from '@/lib/journal/parser';
import { quotedLedgerString } from '@/lib/ledger/valuation';
import { Transaction, type TransactionData } from '@/lib/transactions/model';

/**
 * `ledger print` of the newest transaction whose payee is exactly `payee`.
 * ledger picks the newest: runLedger adds `--sort -date`, and `--head 1`
 * keeps only the first. The payee goes in as a value-expression string, not
 * as a `payee` query term: the query lexer splits a
 * payee like `Joe's (cafe)` at the parenthesis and fails on it.
 */
export const latestPayeeTransactionArgs = (payee: string): string[] => [
  'print',
  '--head',
  '1',
  '--limit',
  `payee == ${quotedLedgerString(payee)}`,
];

/** The transaction `latestPayeeTransactionArgs` printed, or `null` for none. */
export const parseLatestPayeeTransaction = (
  stdout: string
): TransactionData | null => {
  const block = parseBlock(stdout.trim());
  return block ? Transaction.fromParsedBlock(block).toData() : null;
};
