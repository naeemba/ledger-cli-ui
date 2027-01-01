/**
 * The query pattern that matches `account` and its sub-accounts, and no other
 * account. Ledger reads an account argument as an unanchored regex that ignores
 * case, so a bare `Income` also takes in `Expenses:Income Tax` and `income`.
 * `(?-i)` and `(:|$)` work only between slashes: outside them ledger's query
 * parser acts on `(` and `|` before the regex is read.
 *
 * Punctuation goes in as a regex hex code (`.` is `\x2e`) because that parser
 * takes backslashes off and ends the pattern at a `/`. Each code needs four
 * backslashes for one to reach the regex.
 */
export const accountPattern = (account: string): string => {
  const name = account.replace(
    /[!-/;-@[-`{-~]/g,
    (character) => `\\\\\\\\x${character.charCodeAt(0).toString(16)}`
  );
  return `/(?-i)^${name}(:|$)/`;
};
