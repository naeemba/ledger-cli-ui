import {
  commodityMatches,
  commodityNames,
} from '@/features/currencies/actions/symbolMatches';
import type { CommoditySuggestion } from '@/features/currencies/actions/types';

/** The search's answer and the text it answered. */
export type Found = { results: CommoditySuggestion[]; query: string };

/**
 * The journal's own rows that fit what is typed. The search is debounced and
 * slow, so until it answers the list would otherwise still show the rows for
 * the old text, and Enter would pick the first of them.
 */
export const narrowSuggestions = (
  journal: CommoditySuggestion[],
  query: string
): CommoditySuggestion[] =>
  journal.filter((suggestion) => commodityMatches(suggestion, query));

/**
 * The rows the picker lists: the search's answer once it is for this text,
 * the journal's rows that fit it until then. The first row is what Enter
 * picks.
 */
export const rowsToShow = (
  found: Found,
  journal: CommoditySuggestion[],
  query: string
): CommoditySuggestion[] => {
  const trimmed = query.trim();
  return found.query === trimmed
    ? found.results
    : narrowSuggestions(journal, trimmed);
};

/** Whether one of `suggestions` is what is typed, by its name or an alias,
 * whatever its case. */
export const hasSymbol = (
  suggestions: CommoditySuggestion[],
  query: string
): boolean => {
  const needle = query.trim().toUpperCase();
  return suggestions.some((suggestion) =>
    commodityNames(suggestion).some((name) => name.toUpperCase() === needle)
  );
};

/**
 * Whether the typed text may be taken as a new commodity. Not until the
 * journal's own commodities are known: a `kirt` taken before then becomes a
 * second commodity beside the journal's `KIRT`. A list that was read always
 * holds the base currency, so an empty one has not arrived yet, or was not
 * answered (the lookup is rate-limited). And not once the list holds the text
 * in any case: that row is the one to pick.
 */
export const offersFreeText = (
  journal: CommoditySuggestion[],
  query: string
): boolean =>
  journal.length > 0 && query.trim() !== '' && !hasSymbol(journal, query);

/**
 * What the list says when it has no rows. An empty journal list is one that
 * was not answered (see `offersFreeText`), and with it no typed text can be
 * taken as new, so the reason is said rather than "no matches".
 */
export const emptyListMessage = (
  journal: CommoditySuggestion[],
  isSearching: boolean
): string =>
  isSearching
    ? 'Searching…'
    : journal.length === 0
      ? 'Your currencies could not be read. Close this and try again in a moment.'
      : 'No matches';
