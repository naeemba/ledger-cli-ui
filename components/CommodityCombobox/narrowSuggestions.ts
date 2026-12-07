import type { CommoditySuggestion } from '@/features/currencies/actions/types';

/**
 * Whether a journal symbol fits what is typed. The server search and the
 * picker's own narrowing both use this, so the rows shown before the search
 * answers are the rows it will answer with.
 */
export const symbolMatches = (symbol: string, query: string): boolean =>
  symbol.toUpperCase().includes(query.trim().toUpperCase());

/**
 * The journal's own rows that fit what is typed. The search is debounced and
 * slow, so until it answers the list would otherwise still show the rows for
 * the old text, and Enter would pick the first of them.
 */
export const narrowSuggestions = (
  journal: CommoditySuggestion[],
  query: string
): CommoditySuggestion[] =>
  journal.filter(({ symbol }) => symbolMatches(symbol, query));

/**
 * The rows the picker lists: the search's answer once it is for this text,
 * the journal's rows that fit it until then. The first row is what Enter
 * picks.
 */
export const rowsToShow = (
  found: { results: CommoditySuggestion[]; query: string },
  journal: CommoditySuggestion[],
  query: string
): CommoditySuggestion[] => {
  const trimmed = query.trim();
  return found.query === trimmed
    ? found.results
    : narrowSuggestions(journal, trimmed);
};

/** Whether one of `suggestions` is what is typed, whatever its case. */
export const hasSymbol = (
  suggestions: CommoditySuggestion[],
  query: string
): boolean => {
  const needle = query.trim().toUpperCase();
  return suggestions.some(({ symbol }) => symbol.toUpperCase() === needle);
};
