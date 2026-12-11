import { parseBalanceRows } from '@/lib/balance/parse';

/**
 * The `ledger` args that print `account`'s balance on a row of its own name.
 * No account query: ledger folds a parent with one child into the child's row
 * (`Expenses:Fees:Bank`, never `Expenses:Fees`), and a query is a regex whose
 * escaping ledger's query parser mangles (`Assets:Bank (Old)`). `--depth` at
 * the account's own depth rolls every deeper account up into it instead, so
 * its row always exists under its exact name.
 */
export const accountBalanceArgs = (
  account: string,
  currency: string
): string[] => [
  'balance',
  '--no-total',
  '--format',
  '%A|%T\n',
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
