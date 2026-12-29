/**
 * How an account picker words the row that creates what was typed. A name an
 * existing account already ends in is most likely that account, so the row says
 * picking it starts a second one: `Assets:Blubank (new account)` under
 * `Assets:Bank:Blubank`. Any other name keeps the picker's own wording.
 */
export const newAccountLabel =
  (accounts: string[]) =>
  (newAccount: string, typed: string): string | undefined => {
    const ending = `:${typed.toLowerCase()}`;
    return accounts.some((account) => account.toLowerCase().endsWith(ending))
      ? `${newAccount} (new account)`
      : undefined;
  };
