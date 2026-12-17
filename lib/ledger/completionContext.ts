export type CompletionLists = {
  accounts: string[];
  payees: string[];
  commodities: string[];
};

// `exact`: the known entry the token already spells, ignoring case, in the
// entry's own casing, so the options only extend it (typing "delivery tip"
// offers "delivery tip, Samin paid the order"). Null when it spells none.
export type LedgerCompletion = {
  from: number;
  options: string[];
  exact: string | null;
};

// Everything ledger reads before the payee: the date (year optional, `-`, `/`
// or `.`, one-digit month and day), an `=` auxiliary date, a `*` or `!` status
// and a `(code)`, the last two with or without a space after them.
const HEADER_PREFIX =
  /^((?:\d{4}[-/.])?\d{1,2}[-/.]\d{1,2}(?:=\S+)?\s+(?:[*!]\s*)?(?:\([^)]*\)\s*)?)(.*)$/;

// The entries containing `token`, less the one it already spells (ignoring
// case), and that one. Null when there is neither.
const matchingEntries = (
  from: number,
  list: string[],
  token: string
): LedgerCompletion | null => {
  const needle = token.toLowerCase();
  let exact: string | null = null;
  const options = list.filter((entry) => {
    const lowered = entry.toLowerCase();
    if (lowered === needle) exact = entry;
    return lowered !== needle && lowered.includes(needle);
  });
  return options.length > 0 || exact ? { from, options, exact } : null;
};

/**
 * Resolve which ledger suggestion list applies at `pos`, based only on the
 * text of the current line up to the caret. Returns the replacement start
 * offset, the filtered options and the known entry the token already names,
 * or null when there is neither.
 */
export const completionAt = (
  doc: string,
  pos: number,
  lists: CompletionLists
): LedgerCompletion | null => {
  const lineStart = doc.lastIndexOf('\n', pos - 1) + 1;
  const isFirstLine = lineStart === 0;
  const upToCaret = doc.slice(lineStart, pos);

  // Header line: complete the payee after the date, status and code.
  if (isFirstLine) {
    const m = upToCaret.match(HEADER_PREFIX);
    if (!m) return null; // still typing the date
    const payeeToken = m[2];
    const from = lineStart + m[1].length;
    return matchingEntries(from, lists.payees, payeeToken);
  }

  // Posting line must be indented.
  if (!/^\s/.test(upToCaret)) return null;

  // An amount gap (2+ spaces or a tab after the account) splits the line into
  // account region (before) and amount/commodity region (after).
  const hasAmountGap = / {2,}|\t/.test(upToCaret.replace(/^\s+/, ''));

  if (hasAmountGap) {
    // Commodity region: token = text after the last whitespace run.
    const token = upToCaret.slice(upToCaret.search(/\S*$/));
    const from = pos - token.length;
    return matchingEntries(from, lists.commodities, token);
  }

  // Account region: token = the indented account text typed so far.
  const token = upToCaret.replace(/^\s+/, '');
  const from = pos - token.length;
  return matchingEntries(from, lists.accounts, token);
};
