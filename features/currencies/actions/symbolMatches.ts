/**
 * Whether a journal symbol fits what is typed. The server search and the
 * picker's own narrowing both use this, so the rows shown before the search
 * answers are the rows it will answer with.
 */
export const symbolMatches = (symbol: string, query: string): boolean =>
  symbol.toUpperCase().includes(query.trim().toUpperCase());
