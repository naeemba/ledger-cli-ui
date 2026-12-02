import path from 'path';
import 'server-only';
import { FIELD_SEPARATOR, RECORD_SEPARATOR } from './row/registerRows';
import { safeErrorFields } from '@/lib/debt-share/safeError';
import { createLogger } from '@/lib/log';
import type { TransactionRow } from '@/lib/transactions/model';
import runLedger from '@/utils/runLedger';
import { unstable_rethrow } from 'next/navigation';

const log = createLogger('transactions');

/**
 * One register over the whole journal that gives each transaction its positive
 * amounts, one line per commodity, summed and rendered by ledger at the
 * commodity's declared precision (`0.00003744 BTC`, `8,000,000 Toman`).
 *
 * `--group-by` splits the report per transaction, keyed by its file and first
 * line, so `--collapse` sums one transaction's postings per commodity and the
 * key survives the collapse (a collapsed posting loses its own
 * `xact.beg_line`). Exported so the test runs this exact command against the
 * real binary.
 */
export const ROW_AMOUNTS_ARGS = [
  'reg',
  '--limit',
  'amount > 0',
  '--collapse',
  '--group-by',
  'filename + ":" + to_string(xact.beg_line)',
  '--group-title-format',
  `${RECORD_SEPARATOR}%(value)${FIELD_SEPARATOR}`,
  '--format',
  '%(scrub(display_amount))\n',
];

export const rowAmountKey = (file: string, startLine: number): string =>
  `${file}:${startLine}`;

/**
 * Splits {@link ROW_AMOUNTS_ARGS}' output into key → '\n'-joined amounts.
 * ledger keeps an include path as the journal spelled it (`/d/./2025.ledger`),
 * while the parser's `row.file` went through `path.resolve`, so the file half
 * is normalised the same way or the join misses.
 */
export const parseRowAmounts = (stdout: string): Map<string, string> =>
  new Map(
    stdout
      .split(RECORD_SEPARATOR)
      .filter((chunk) => chunk.includes(FIELD_SEPARATOR))
      .map((chunk) => {
        const [key, amounts] = chunk.split(FIELD_SEPARATOR);
        const separator = key.lastIndexOf(':');
        const lines = amounts
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean);
        return [
          rowAmountKey(
            path.resolve(key.slice(0, separator)),
            Number(key.slice(separator + 1))
          ),
          lines.join('\n'),
        ];
      })
  );

/**
 * The amounts for every transaction in the signed-in user's journal. A journal
 * ledger refuses still lists its transactions, without amounts: the list is
 * where the person finds the transaction to fix.
 */
export const loadRowAmounts = async (): Promise<Map<string, string>> => {
  try {
    return parseRowAmounts(
      await runLedger(ROW_AMOUNTS_ARGS, { sortByDate: false })
    );
  } catch (error) {
    unstable_rethrow(error);
    // ledger's stderr quotes journal lines: log only the error's name and code.
    log.error({ ...safeErrorFields(error) }, 'ledger refused the row amounts');
    return new Map();
  }
};

export const withRowAmounts = (
  rows: TransactionRow[],
  amounts: Map<string, string>
): TransactionRow[] =>
  rows.map((row) =>
    row.file && row.startLine
      ? { ...row, amount: amounts.get(rowAmountKey(row.file, row.startLine)) }
      : row
  );
