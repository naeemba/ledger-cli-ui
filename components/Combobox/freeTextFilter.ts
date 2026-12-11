import { defaultFilter } from 'cmdk';

/** The cmdk value of the "Use …" row, a string no option can be. */
export const FREE_TEXT_ITEM_VALUE = '\u0000free-text';

/**
 * cmdk's own ranking, in three tiers so Enter picks what was meant:
 * 1. an option holding the typed text unbroken (`Assets:Bank:Blubank` for
 *    "Blubank"), so Enter posts to it rather than a new `Assets:Blubank`;
 * 2. the "Use …" row, which as typed would be an exact match and win;
 * 3. an option matching only scattered letters (`Expenses:Restaurant` for
 *    "Rent"), so Enter still creates `Expenses:Rent`.
 * cmdk's score tops out at 1, so `1 + score` keeps tier 1 above the row.
 */
export const freeTextFilter = (
  value: string,
  search: string,
  keywords?: string[]
): number => {
  if (value === FREE_TEXT_ITEM_VALUE) return 1;
  const typed = search.trim();
  const score = defaultFilter(value, typed, keywords);
  return value.toLowerCase().includes(typed.toLowerCase()) ? 1 + score : score;
};
