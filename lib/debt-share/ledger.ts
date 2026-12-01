import type { SharedDebtNet, SharedDebtRow } from './payload';
import {
  netByCommodityArgs,
  parseNetByCommodity,
  personPatterns,
} from '@/features/debts/parse';
import {
  FIELD_SEPARATOR,
  RECORD_SEPARATOR,
} from '@/features/transactions/row/registerRows';

// `--amount -amount` makes ledger negate every posting, so the figures read
// from the viewer's side. No `-X`: each amount stays in its own commodity.
const VIEWER_SIDE = ['--amount', '-amount'];

/**
 * One person's postings, sorted by date ascending. Ledger accumulates the
 * running total in output order, so file order would give a backdated entry the
 * wrong balance, and `--sort -date` would total from the newest row. The caller
 * reverses the parsed rows for display. A multi-commodity running total spans
 * several lines, so rows are framed by separators, not newlines. `--` stops
 * option parsing so a person name can't smuggle a flag.
 */
export const sharedRowsArgs = (person: string): string[] => [
  'register',
  ...VIEWER_SIDE,
  '--sort',
  'date',
  '--format',
  `${RECORD_SEPARATOR}%(format_date(date, "%Y-%m-%d"))${FIELD_SEPARATOR}%(scrub(display_amount))${FIELD_SEPARATOR}%(scrub(display_total))${FIELD_SEPARATOR}%P\n`,
  '--',
  ...personPatterns(person),
];

const lines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export const parseSharedRows = (stdout: string): SharedDebtRow[] =>
  stdout
    .split(RECORD_SEPARATOR)
    .filter((record) => record.includes(FIELD_SEPARATOR))
    .map((record) => {
      const [date, amount, total, payee] = record.split(FIELD_SEPARATOR);
      return {
        date: date.trim(),
        payee: payee.trim(),
        amount: amount.trim(),
        balance: lines(total),
      };
    })
    .reverse();

/** Net per commodity, from the viewer's side. */
export const sharedNetArgs = (person: string): string[] =>
  netByCommodityArgs(person, VIEWER_SIDE);

/** Negative means the viewer owes the owner. */
export const parseSharedNet = (stdout: string): SharedDebtNet[] =>
  parseNetByCommodity(stdout).map(({ quantity, amount }) => ({
    amount,
    direction: quantity < 0 ? 'viewer-owes' : 'owner-owes',
  }));
