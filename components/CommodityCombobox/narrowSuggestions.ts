import type { CommoditySuggestion } from '@/features/currencies/actions/types';

/**
 * The journal's own rows that fit what is typed, by the rule the server search
 * finds them with. The search is debounced and slow, so until it answers the
 * list would otherwise still show the rows for the old text, and Enter would
 * pick the first of them.
 */
export const narrowSuggestions = (
  journal: CommoditySuggestion[],
  query: string
): CommoditySuggestion[] => {
  const needle = query.trim().toUpperCase();
  return journal.filter(({ symbol }) => symbol.toUpperCase().includes(needle));
};

/** Whether one of `suggestions` is what is typed, whatever its case. */
export const hasSymbol = (
  suggestions: CommoditySuggestion[],
  query: string
): boolean => {
  const needle = query.trim().toUpperCase();
  return suggestions.some(({ symbol }) => symbol.toUpperCase() === needle);
};
