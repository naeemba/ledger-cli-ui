export type AccountRole =
  'asset' | 'liability' | 'income' | 'expense' | 'equity' | 'unknown';

const ROOT_TO_ROLE: Record<string, AccountRole> = {
  Assets: 'asset',
  Liabilities: 'liability',
  Income: 'income',
  Expenses: 'expense',
  Equity: 'equity',
};

// Every role an account can have. A picker offering all of them cannot tell
// what a new name is, so it keeps one as typed.
export const ALL_ROLES: AccountRole[] = Object.values(ROOT_TO_ROLE);

// The accounts money actually sits in — what a picker offers when the entry
// moves cash rather than booking it against income or an expense.
export const MONEY_ROLES: AccountRole[] = ['asset', 'liability'];

export const isMoneyRole = (role: AccountRole): boolean =>
  MONEY_ROLES.includes(role);

// What money can be paid from or moved between: the money accounts, plus
// equity, where an owner's or partner's own money is kept.
export const FUNDING_ROLES: AccountRole[] = [...MONEY_ROLES, 'equity'];

export const isFundingRole = (role: AccountRole): boolean =>
  FUNDING_ROLES.includes(role);

export const classifyAccount = (account: string): AccountRole => {
  const root = account.split(':')[0]?.trim() ?? '';
  return ROOT_TO_ROLE[root] ?? 'unknown';
};

export const accountsForRole = (
  accounts: string[],
  role: AccountRole
): string[] => accounts.filter((a) => classifyAccount(a) === role);

/**
 * The account a name typed into a role's picker creates. A name under no root
 * the journal already has goes under the role's own: a bare "Entertainment"
 * typed as an expense would otherwise become a top-level account that no
 * spending total counts. A root the journal keeps accounts under is left
 * alone, whatever it is called, so a journal with its own roots can still
 * grow them. A name an existing account already has, in any case, is that
 * account: a phone keyboard's `food` must not start a second `Expenses:Food`.
 */
export const accountUnderRole = (
  typed: string,
  role: AccountRole,
  accounts: string[]
): string => {
  const built = buildUnderRole(typed, role, accounts);
  return (
    accounts.find((account) => account.toLowerCase() === built.toLowerCase()) ??
    built
  );
};

const buildUnderRole = (
  typed: string,
  role: AccountRole,
  accounts: string[]
): string => {
  const [root, ...rest] = typed.split(':');
  // Only a root with accounts under it: a stray top-level `Entertainment`,
  // saved by mistake once, must not keep the next one out of Expenses.
  if (accounts.some((account) => account.startsWith(`${root}:`))) return typed;
  const roots = Object.keys(ROOT_TO_ROLE);
  // ledger tells `expenses:Fun` from `Expenses:Fun`; a phone keyboard does not.
  const known = roots.find(
    (name) => name.toLowerCase() === root.trim().toLowerCase()
  );
  if (known) return [known, ...rest].join(':');
  const roleRoot = roots.find((name) => ROOT_TO_ROLE[name] === role);
  return roleRoot ? `${roleRoot}:${typed}` : typed;
};

/** Whether two account fields name one account; two blank ones do not. */
export const isSameAccount = (one: string, other: string): boolean =>
  one.trim() !== '' && one.trim() === other.trim();
