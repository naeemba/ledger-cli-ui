import { z } from 'zod';
import { classifyAccount } from '@/features/transactions/entry/types/accountRole';
import {
  EXACT_AMOUNT,
  ownBalancesArgs,
  parseTaggedAmounts,
  SHOWN_AMOUNT,
  taggedPostingsArgs,
  type LedgerAmount,
} from '@/lib/balance/ledgerAmounts';
import { assignmentsOf, NOT_TYPED } from '@/lib/balance/unbookable';
import { quotedLedgerString } from '@/lib/ledger/valuation';
import {
  transactionDraftSchema,
  type TransactionDraft,
} from '@/lib/transactions/schema';

/**
 * The monthly check: the owner types the balance each of their places (wallets,
 * exchanges, bank accounts) shows, and balance assignments book whatever went
 * missing to an expense posting: the fee account, or the unexplained account
 * for a row the owner marks as not a fee. ledger works out every difference;
 * this module only builds the transactions and parses what ledger prints.
 */

export const DEFAULT_FEE_ACCOUNT = 'Expenses:Fees:MovingMoney';
export const DEFAULT_UNEXPLAINED_ACCOUNT = 'Expenses:Unreconciled';
const MONTHLY_CHECK_PAYEE = 'Monthly check';

/**
 * Marks each candidate transaction in a preview run, so `reg` prints only
 * them. Its value is the draft's index, printed on every posting, so each
 * posting can be traced back to the transaction that holds it.
 */
export const PREVIEW_TAG = 'LedgeriaMonthlyCheckPreview';

/**
 * Every Assets account except receivables: money owed to the owner is not in
 * a place they can look at.
 */
export const BOOK_BALANCES_ARGS = ownBalancesArgs(
  SHOWN_AMOUNT,
  '^Assets',
  'and',
  'not',
  '^Assets:Receivable'
);

/**
 * Every balance a check can settle against: "Add a place" takes receivables,
 * liabilities and accounts under any root of the owner's own (`Aktiva:Bank`)
 * too, so this leaves out what is not a place rather than naming the places.
 * `(:|$)` keeps in a root that only starts alike (`EquityBank:Savings`). Without
 * the slashes ledger reads the brackets as its own and matches nothing.
 * An assignment skips virtual postings.
 * Tested exactly: the decimals ledger has seen a commodity with can be raised
 * by entries after the day.
 */
export const CHECKABLE_BALANCES_ARGS = ownBalancesArgs(
  EXACT_AMOUNT,
  'not',
  '/^(Income|Expenses|Equity)(:|$)/',
  '--real'
);

/**
 * What the candidates' balance assignments settle against: each checked
 * account's balance ahead of them. `--real` because an assignment skips virtual
 * postings. `--empty` keeps a parent its sub-accounts cancel to zero, whose
 * own balance is not.
 */
export const balancesBeforeArgs = (drafts: TransactionDraft[]): string[] => {
  const accounts = assignmentsOf(drafts).map(({ account }) => account);
  const checked = [...new Set(accounts)]
    .map((account) => `account == ${quotedLedgerString(account)}`)
    .join(' or ');
  return ownBalancesArgs(
    EXACT_AMOUNT,
    '--real',
    '--empty',
    '--limit',
    `not has_tag("${PREVIEW_TAG}") and ${NOT_TYPED} and (${checked})`
  );
};

/** Every posting ledger computed for the candidates, led by its draft's index. */
export const PREVIEW_ARGS = taggedPostingsArgs(
  PREVIEW_TAG,
  `has_tag("${PREVIEW_TAG}")`
);

/**
 * Where a row's difference goes: `fee` is what moving money cost, booked to
 * the fee account; `unexplained` is anything else (a coffee never logged, a
 * missing entry), kept out of the fees report on its own account.
 */
const targetSchema = z.enum(['fee', 'unexplained']);

/** A row nobody marked: a gap is a fee unless the owner says otherwise. */
export const DEFAULT_TARGET = 'fee' satisfies z.infer<typeof targetSchema>;

/** A place's balance as the owner read it off its app; empty means unchecked. */
const checkedPlaceSchema = z.object({
  account: z.string(),
  commodity: z.string(),
  amount: z.string(),
  target: targetSchema.default(DEFAULT_TARGET),
});

/** What the page sends; parsed here since a server action takes any body. */
const monthlyCheckInputSchema = z.object({
  date: z.string(),
  feeAccount: z.string(),
  unexplainedAccount: z.string().default(DEFAULT_UNEXPLAINED_ACCOUNT),
  places: z.array(checkedPlaceSchema),
});

export type DifferenceTarget = z.infer<typeof targetSchema>;
export type CheckedPlace = z.input<typeof checkedPlaceSchema>;
export type MonthlyCheckInput = z.input<typeof monthlyCheckInputSchema>;

/**
 * The transactions the check writes: a balance assignment (`= CUR amt`, blank
 * amount) per place the owner typed, and one blank posting that takes the
 * difference. ledger allows one blank posting per transaction, so each account
 * a difference goes to gets its own. So does each commodity: ledger refuses a
 * transaction whose assignments are all met in two or more ("There cannot be
 * null amounts after balancing a transaction"). Places left empty write nothing.
 */
export const buildMonthlyCheckDrafts = (
  body: unknown
):
  | {
      ok: true;
      drafts: TransactionDraft[];
      feeAccount: string;
      unexplainedAccount: string;
      targetAccounts: string[];
    }
  | { ok: false; message: string } => {
  const parsedInput = monthlyCheckInputSchema.safeParse(body);
  if (!parsedInput.success) {
    return { ok: false, message: 'The check could not be read.' };
  }
  const input = parsedInput.data;
  const accountFor: Record<DifferenceTarget, string> = {
    fee: input.feeAccount.trim(),
    unexplained: input.unexplainedAccount.trim(),
  };
  // Both are checked even when no row uses one: a save remembers both.
  for (const [target, account] of Object.entries(accountFor)) {
    if (classifyAccount(account) !== 'expense') {
      return {
        ok: false,
        message: `The ${target} account must be an Expenses account.`,
      };
    }
  }
  const checked = input.places.filter((place) => place.amount.trim() !== '');
  if (checked.length === 0) {
    return { ok: false, message: 'Type the balance of at least one place.' };
  }
  const placesByAccount = Map.groupBy(
    checked,
    (place) => accountFor[place.target]
  );
  const drafts: TransactionDraft[] = [];
  const groups = [...placesByAccount].flatMap(([targetAccount, places]) =>
    [...Map.groupBy(places, (place) => place.commodity).values()].map(
      (sameCommodity) => ({ targetAccount, places: sameCommodity })
    )
  );
  for (const { targetAccount, places } of groups) {
    const parsed = transactionDraftSchema.safeParse({
      date: input.date,
      payee: MONTHLY_CHECK_PAYEE,
      status: 'none',
      postings: [
        ...places.map((place) => ({
          account: place.account,
          amount: '',
          currency: '',
          assertion: { amount: place.amount, currency: place.commodity },
        })),
        { account: targetAccount, amount: '', currency: '' },
      ],
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const row = issue.path[0] === 'postings' ? Number(issue.path[1]) : NaN;
      const place = places[row];
      return {
        ok: false,
        message: place
          ? `${place.account} (${place.commodity}): ${issue.message}`
          : issue.message,
      };
    }
    drafts.push(parsed.data);
  }
  return {
    ok: true,
    drafts,
    feeAccount: accountFor.fee,
    unexplainedAccount: accountFor.unexplained,
    targetAccounts: [...placesByAccount.keys()],
  };
};

/** What ledger makes of the check's own transactions. */
type CheckSummary = {
  /** What ledger moved in each place: its assigned amount, by commodity. */
  differences: LedgerAmount[];
  /** What ledger put on each target account's posting, by commodity. */
  booked: LedgerAmount[];
  /** One line per place holding more than its balance on the day, when a target is negative. */
  gains: string[];
};

export type MonthlyCheckPreview = CheckSummary & {
  /** The day the check is dated, which decides its place in the journal. */
  date: string;
  /** Each checked account's own balance ahead of the check, by commodity. */
  before: LedgerAmount[];
  /** Each typed balance's exact gap that is too small for its assignment to book. */
  unbookable: LedgerAmount[];
};

const leafName = (account: string) => account.split(':').at(-1) ?? account;

const isNegative = (quantity: string) => quantity.startsWith('-');

/**
 * One candidate transaction's postings, split into the per-place differences
 * and what its target account takes. A target below zero means more money
 * than the balance on the day; the places that grew in that commodity are named,
 * since the likely cause is an income or conversion not entered yet.
 */
const summarizeTransaction = (
  postings: LedgerAmount[],
  targetAccounts: string[]
): CheckSummary => {
  const isTarget = (posting: LedgerAmount) =>
    targetAccounts.includes(posting.account);
  const booked = postings.filter(isTarget);
  const differences = postings.filter((posting) => !isTarget(posting));
  const gainCommodities = new Set(
    booked
      .filter((amount) => isNegative(amount.quantity))
      .map((amount) => amount.commodity)
  );
  const gains = differences
    .filter(
      (difference) =>
        gainCommodities.has(difference.commodity) &&
        !isNegative(difference.quantity)
    )
    .map(
      (difference) =>
        `${leafName(difference.account)} has ${difference.quantity} ${difference.commodity} more than its balance on the day. Probably an income or conversion you have not entered yet.`
    );
  return { differences, booked, gains };
};

/**
 * Summarizes each candidate transaction on its own, grouped by the draft index
 * every line starts with: a row marked for one account never warns because of
 * what another account took. Grouping on the target posting would not do, since
 * a transaction whose differences cancel out prints none.
 */
export const summarizePreview = (
  stdout: string,
  targetAccounts: string[]
): CheckSummary => {
  const postingsByDraft = Map.groupBy(
    parseTaggedAmounts(stdout),
    (line) => line.tag
  );
  const summaries = [...postingsByDraft.values()].map((lines) =>
    summarizeTransaction(
      lines.map((line) => line.amount),
      targetAccounts
    )
  );
  return {
    differences: summaries.flatMap((summary) => summary.differences),
    booked: summaries.flatMap((summary) => summary.booked),
    gains: summaries.flatMap((summary) => summary.gains),
  };
};
