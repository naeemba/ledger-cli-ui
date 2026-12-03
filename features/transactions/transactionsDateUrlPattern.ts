// The placeholders are appended by hand: URLSearchParams would encode them as
// %7Bfrom%7D, and DateFilter's replace of '{from}' would never match.
export const transactionsDateUrlPattern = (search: string) => {
  const query = new URLSearchParams(search);
  query.delete('start');
  query.delete('end');
  const rest = query.toString();
  return `/transactions?${rest ? rest + '&' : ''}start={from}&end={to}`;
};
