import {
  FIELD_SEPARATOR,
  RECORD_SEPARATOR,
  isPseudoPayee,
} from '@/features/transactions/row/registerRows';
import { valuedAtEndOf } from '@/lib/ledger/valuation';
import { dayAfter } from '@/utils/date';
import parseAmountColumn from '@/utils/parseAmountColumn';

export type PayeeRow = { payee: string; total: number };

// Format for the by-payee register surfaces (Payees page + CSV export). A
// payee is free text, so it uses the shared control-char separators instead of
// a printable marker that could appear inside a payee.
const PAYEE_REGISTER_FORMAT = `${RECORD_SEPARATOR}%P${FIELD_SEPARATOR}%t\n`;

/**
 * The by-payee register the Payees page and its CSV export both run.
 * `--by-payee --collapse` makes ledger emit one converted row per payee and
 * `--sort '-display_amount'` ranks them descending by converted value, so
 * there is no JS summing or sorting, and no plain register, which segfaults
 * ledger 3.4.1 under `-X` (LEDGER-AUDIT.md #5). `start` and `end` are the
 * range as shown, both inclusive. Every posting is valued at the end of the
 * To day, as the balance reports are: `-X` in a register would price each
 * one on its own date and leave later rates out.
 */
export const payeeRegisterArgs = (
  currency: string,
  start?: string,
  end?: string
): string[] => {
  const args = [
    'reg',
    '^Expenses',
    ...valuedAtEndOf(currency, end),
    '--by-payee',
    '--collapse',
    '--sort',
    '-display_amount',
    '--format',
    PAYEE_REGISTER_FORMAT,
  ];
  if (start) args.push('-b', start);
  if (end) args.push('-e', dayAfter(end));
  return args;
};

/**
 * Parse `ledger reg ^Expenses --by-payee --collapse -X <base>
 * --sort '-display_amount' --format PAYEE_REGISTER_FORMAT` output. Ledger
 * already collapses to one converted row per payee and sorts them descending,
 * so this only maps each `<payee><FIELD_SEPARATOR><amount>` record to a typed
 * row, drops the revaluation pseudo-payee, and keeps positive spend — no JS
 * re-summing or re-sorting (that was the reimplementation ledger does better).
 */
export const parsePayeeRows = (stdout: string): PayeeRow[] => {
  const rows: PayeeRow[] = [];
  for (const chunk of stdout.split(RECORD_SEPARATOR)) {
    const [payee, amount] = chunk.split(FIELD_SEPARATOR).map((s) => s.trim());
    if (!payee || !amount || isPseudoPayee(payee)) continue;
    const total = parseAmountColumn(amount);
    if (total > 0) rows.push({ payee, total });
  }
  return rows;
};
