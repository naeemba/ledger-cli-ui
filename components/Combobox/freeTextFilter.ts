import { defaultFilter } from 'cmdk';

/** The cmdk value of the "Use …" row, a string no option can be. */
export const FREE_TEXT_ITEM_VALUE = '\u0000free-text';

/**
 * cmdk's own ranking, with the "Use …" row kept below every option the text
 * matches, even by scattered letters further down the list. Ranked as typed,
 * the row's value is the text itself, an exact match that cmdk would
 * highlight over the real `Assets:Bank:Blubank` "Blubank" also matches, so
 * Enter would post to a new `Assets:Blubank`. Above zero, it still shows, and
 * is the one Enter picks, when no option matches. The search is trimmed so a
 * trailing space cannot drop a match to zero.
 */
export const freeTextFilter = (
  value: string,
  search: string,
  keywords?: string[]
): number =>
  value === FREE_TEXT_ITEM_VALUE
    ? Number.MIN_VALUE
    : defaultFilter(value, search.trim(), keywords);
