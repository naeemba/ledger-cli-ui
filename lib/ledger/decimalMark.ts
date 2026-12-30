import type { DecimalMark } from '@/utils/amountParts';

/**
 * Has ledger print a half, `0,5` under `--decimal-comma` wherever the journal
 * or an include sets it. A posting has to exist for a row to print, and
 * `ledger eval` always answers `0.5`.
 */
export const DECIMAL_MARK_ARGS = ['reg', '--head', '1', '--format', '%(1/2)\n'];

/** The mark in {@link DECIMAL_MARK_ARGS}' output; a point for no postings. */
export const parseDecimalMark = (stdout: string): DecimalMark =>
  stdout.includes(',') ? ',' : '.';
