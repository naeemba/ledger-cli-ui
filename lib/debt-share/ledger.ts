import type { SharedDebtNet, SharedDebtRow } from './payload';
import {
  netByCommodityArgs,
  parseNetByCommodity,
  personPatterns,
} from '@/features/debts/parse';

// Framing that can't occur in ledger's rendered amounts or (realistically) a
// payee: a record separator before each row and a unit separator between
// fields. A multi-commodity running total spans several lines, so rows can't
// be split on newlines.
const RECORD = '\x1e';
const FIELD = '\x1f';

// `--amount -amount` makes ledger negate every posting, so the figures read
// from the viewer's side. No `-X`: each amount stays in its own commodity.
const VIEWER_SIDE = ['--amount', '-amount'];

/**
 * One person's postings, sorted by date ascending. Ledger accumulates the
 * running total in output order, so file order would give a backdated entry the
 * wrong balance, and `--sort -date` would total from the newest row. The caller
 * reverses the parsed rows for display. `--` stops option parsing so a person
 * name can't smuggle a flag.
 */
export const sharedRowsArgs = (person: string): string[] => [
  'register',
  ...VIEWER_SIDE,
  '--sort',
  'date',
  '--format',
  `${RECORD}%(format_date(date, "%Y-%m-%d"))${FIELD}%(scrub(display_amount))${FIELD}%(scrub(display_total))${FIELD}%P\n`,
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
    .split(RECORD)
    .filter((record) => record.includes(FIELD))
    .map((record) => {
      const [date, amount, total, payee] = record.split(FIELD);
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
