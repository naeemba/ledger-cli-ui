import { parseBalanceRows } from '@/lib/balance/parse';

/**
 * The `ledger` args that print `account`'s own amount on a row of its own
 * name — the amount a balance assignment (`Account  = X`) settles against,
 * which excludes sub-accounts. No account query: ledger folds a parent with
 * one child into the child's row (`Expenses:Fees:Bank`, never
 * `Expenses:Fees`), and a query is a regex whose escaping ledger's query
 * parser mangles (`Assets:Bank (Old)`). `--depth` at the account's own depth
 * keeps its row under its exact name, and `display_amount` (not `%T`) prints
 * its own postings without the children rolled up beneath it. `--empty`
 * keeps a row whose total is zero but whose own amount is not (a parent
 * cancelled by its sub-accounts), which `balance` would otherwise hide.
 */
export const accountBalanceArgs = (
  account: string,
  currency: string
): string[] => [
  'balance',
  '--no-total',
  '--empty',
  '--format',
  '%A|%(display_amount)\n',
  '--depth',
  String(account.split(':').length),
  ...(currency ? ['-X', currency] : []),
];

/** Strip thousands separators and any non-numeric commodity token. */
const toNumber = (raw: string): string => {
  const cleaned = raw.replace(/,/g, '').replace(/[^0-9.\-]/g, '');
  return cleaned === '' || cleaned === '-' ? '0' : cleaned;
};

export const extractAccountBalance = (
  stdout: string,
  account: string
): string => {
  const row = parseBalanceRows(stdout).find((r) => r.account === account);
  return row ? toNumber(row.amount) : '0';
};

/** Reject argv flag-smuggling: a non-empty value that does not begin with '-'. */
export const isSafeLedgerArg = (value: string): boolean => {
  const v = value.trim();
  return v !== '' && !v.startsWith('-');
};
