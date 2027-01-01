/**
 * The two query patterns that match `account` and its sub-accounts, and no
 * other account. Ledger reads an account argument as an unanchored regex, so a
 * bare `Income` also takes in `Expenses:Income Tax`. One pattern for both is
 * not possible: with `(:|$)` the `$` branch lets siblings through.
 *
 * Punctuation goes in as a regex hex code (`.` is `\x2e`) because ledger's
 * query parser acts on `(`, `|` and `/` before the regex is read, even behind a
 * backslash: `Loan \\(2024\\)` stops it with an error. That parser also takes
 * off one backslash, so the code needs two.
 */
export const accountPatterns = (account: string): [string, string] => {
  const name = account.replace(
    /[!-/;-@[-`{-~]/g,
    (character) => `\\\\x${character.charCodeAt(0).toString(16)}`
  );
  return [`^${name}$`, `^${name}:`];
};
