export type CompletionLists = {
  accounts: string[];
  payees: string[];
  commodities: string[];
};

// `exact`: the token already names a known entry exactly, so the options only
// extend it (typing "delivery tip" offers "delivery tip, Samin paid the order").
export type LedgerCompletion = {
  from: number;
  options: string[];
  exact: boolean;
};

const HEADER_PREFIX = /^(\d{4}[-/]\d{2}[-/]\d{2}\s+(?:[*!]\s+)?)(.*)$/;

// The options containing `token`, less the one it already spells (ignoring
// case), and whether that one was there.
const result = (
  from: number,
  list: string[],
  token: string
): LedgerCompletion | null => {
  const needle = token.toLowerCase();
  let exact = false;
  const options = list.filter((o) => {
    const option = o.toLowerCase();
    if (option === needle) exact = true;
    return option !== needle && option.includes(needle);
  });
  return options.length > 0 ? { from, options, exact } : null;
};

/**
 * Resolve which ledger suggestion list applies at `pos`, based only on the
 * text of the current line up to the caret. Returns the replacement start
 * offset, the filtered options and whether the token already names a known
 * entry, or null when nothing should be suggested.
 */
export const completionAt = (
  doc: string,
  pos: number,
  lists: CompletionLists
): LedgerCompletion | null => {
  const lineStart = doc.lastIndexOf('\n', pos - 1) + 1;
  const isFirstLine = lineStart === 0;
  const upToCaret = doc.slice(lineStart, pos);

  // Header line: complete the payee after the date (and optional status).
  if (isFirstLine) {
    const m = upToCaret.match(HEADER_PREFIX);
    if (!m) return null; // still typing the date
    const payeeToken = m[2];
    const from = lineStart + m[1].length;
    return result(from, lists.payees, payeeToken);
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
    return result(from, lists.commodities, token);
  }

  // Account region: token = the indented account text typed so far.
  const token = upToCaret.replace(/^\s+/, '');
  const from = pos - token.length;
  return result(from, lists.accounts, token);
};
