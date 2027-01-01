import { z } from 'zod';
import { classifyAccount } from '@/features/transactions/entry/types/accountRole';
import { unquote } from '@/lib/commodities/blocks';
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

const amountPartsFormat = (expression: string) =>
  `%(account)|%(quantity(scrub(${expression})))|%(commodity(scrub(${expression})))\n`;

/**
 * The `balance` args for one line per account and commodity it holds, over
 * what `selection` picks, for the balances `display` holds for.
 * `--group-by commodity` splits a multi-commodity balance so each line's amount
 * is a single amount ledger can hand back as quantity and commodity.
 *
 * Each line is the account's own balance (`amount`), not its total with
 * sub-accounts (`display_total`): a balance assignment sets the own balance,
 * so listing the total would make `Assets:Bank` show its savings sub-account's
 * money too, and typing that number back would book it as a gain.
 * `--empty` keeps a parent whose sub-accounts cancel it (Bank -20 beside
 * Bank:Savings 20), which ledger drops for its zero total. `display` must test
 * the amount, to drop one whose own balance is zero: `--flat` keeps it for its
 * sub-accounts' money, and its empty row would have no commodity.
 */
const ownBalancesArgs = (display: string, ...selection: string[]): string[] => [
  'balance',
  ...selection,
  '--flat',
  '--no-total',
  '--group-by',
  'commodity',
  '--empty',
  '--display',
  display,
  '--format',
  amountPartsFormat('amount'),
];

/**
 * Holds for an amount that is not zero as displayed: ledger takes an assignment
 * as met when the gap rounds to zero at the commodity's decimals, so typing 0
 * for USDT 0.00315853 would book nothing and the row would come back every
 * month.
 */
const SHOWN_AMOUNT = 'scrub(amount)';

/**
 * Holds for an amount that is not zero, however small: a plain `amount` is
 * tested at its commodity's decimals. `scrub` joins lots of one commodity,
 * which `quantity` refuses apart.
 */
const EXACT_AMOUNT = 'quantity(scrub(amount))';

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

/** Each place the drafts check, with the balance typed for it. */
const assignmentsOf = (drafts: TransactionDraft[]) =>
  drafts
    .flatMap((draft) => draft.postings)
    .flatMap(({ account, assertion }) =>
      assertion ? [{ account, ...assertion }] : []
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

/**
 * Marks the transaction {@link typedBalances} adds to a preview run. On each of
 * its postings the value is the posting's index, in the order ledger settles
 * the assignments.
 */
const TYPED_TAG = 'LedgeriaMonthlyCheckTyped';

/** Leaves out {@link typedBalances}, and what automated transactions add to it. */
export const NOT_TYPED = `not has_tag("${TYPED_TAG}")`;

/**
 * The typed balances as virtual postings, for {@link unbookableArgs} to
 * subtract from. Goes after the candidates: virtual postings move no balance
 * an assignment settles against. The transaction is tagged too, which marks
 * what the owner's automated transactions add to it.
 */
export const typedBalances = (
  drafts: TransactionDraft[]
): TransactionDraft => ({
  date: drafts[0].date,
  payee: MONTHLY_CHECK_PAYEE,
  status: 'none',
  note: `:${TYPED_TAG}:`,
  postings: assignmentsOf(drafts).map(
    ({ account, amount, currency }, index) => ({
      account: `(${account})`,
      amount,
      currency,
      comment: `${TYPED_TAG}: ${index}`,
    })
  ),
});

/** Every posting `limit` picks, led by its value for `tag`. */
const taggedPostingsArgs = (tag: string, limit: string): string[] => [
  'register',
  '--limit',
  limit,
  '--format',
  `%(tag("${tag}"))|${amountPartsFormat('display_amount')}`,
];

/** Every posting ledger computed for the candidates, led by its draft's index. */
export const PREVIEW_ARGS = taggedPostingsArgs(
  PREVIEW_TAG,
  `has_tag("${PREVIEW_TAG}")`
);

/** The typed balances under the names ledger knows their places by, a 0 too. */
const TYPED_PLACES_ARGS = [
  ...taggedPostingsArgs(TYPED_TAG, `has_tag("${TYPED_TAG}") and actual`),
  '--empty',
];

/** A checked place under ledger's own names, and its typed posting's index. */
type TypedPlace = { account: string; commodity: string; index: string };

/**
 * The places {@link TYPED_PLACES_ARGS} printed. Two rows can name one place, by
 * an alias; the last one counts, since its assignment replaces the others'.
 */
const parseTypedPlaces = (stdout: string): TypedPlace[] => [
  ...new Map(
    parseTaggedAmounts(stdout).map(
      ({ tag, amount: { account, commodity } }): [string, TypedPlace] => [
        `${account}|${commodity}`,
        { account, commodity, index: tag },
      ]
    )
  ).values(),
];

/**
 * What is left between each typed balance and the one its assignment gives the
 * place: a gap that rounds to zero at the commodity's decimals, for which the
 * assignment books nothing. Picking typed postings by index leaves out what an
 * automated transaction adds to them. A gap that does not round to zero is one
 * an automated transaction opened after the assignment was met.
 * ponytail: this rounds at the decimals ledger knows after the last row, so a
 * later row typed with more decimals hides an earlier row's gap in a commodity
 * with no declared format; that save raises the decimals, so the next check
 * books it.
 */
const unbookableArgs = (places: TypedPlace[]): string[] => {
  const typed = `has_tag("${TYPED_TAG}")`;
  const checked = places
    .map(({ account, commodity, index }) =>
      [
        `(account == ${quotedLedgerString(account)}`,
        // ledger prints the quotes a name needs, but names it without them.
        `commodity == commodity({1 ${quotedLedgerString(unquote(commodity))}})`,
        `(${typed} ? tag("${TYPED_TAG}") == "${index}" : real))`,
      ].join(' and ')
    )
    .join(' or ');
  return ownBalancesArgs(
    `${EXACT_AMOUNT} and not (${SHOWN_AMOUNT})`,
    '--amount',
    `${typed} ? amount : -amount`,
    '--limit',
    checked
  );
};

/** Each gap of {@link unbookableArgs}, on a journal that ends in {@link typedBalances}. */
export const readUnbookable = async (
  run: (args: string[]) => Promise<string>
): Promise<LedgerAmount[]> => {
  const places = parseTypedPlaces(await run(TYPED_PLACES_ARGS));
  return parseLedgerAmounts(await run(unbookableArgs(places)));
};

/** One amount as ledger printed it: its account, quantity and commodity. */
export type LedgerAmount = {
  account: string;
  quantity: string;
  commodity: string;
};

export const formatLedgerAmount = (amount: LedgerAmount) =>
  `${amount.commodity} ${amount.quantity}`;

/**
 * Lines of `account|quantity|commodity`. Split from the right, since an
 * account name may hold a `|`; `--group-by` heading lines have none and drop.
 */
export const parseLedgerAmounts = (stdout: string): LedgerAmount[] =>
  stdout.split('\n').flatMap((line) => {
    const commodityAt = line.lastIndexOf('|');
    const quantityAt = line.lastIndexOf('|', commodityAt - 1);
    if (quantityAt <= 0) return [];
    return [
      {
        account: line.slice(0, quantityAt),
        quantity: line.slice(quantityAt + 1, commodityAt),
        commodity: line.slice(commodityAt + 1),
      },
    ];
  });

/** Lines of {@link taggedPostingsArgs}, each split into its tag and amount. */
const parseTaggedAmounts = (stdout: string) =>
  stdout.split('\n').flatMap((line) => {
    const tagEnd = line.indexOf('|');
    return parseLedgerAmounts(line.slice(tagEnd + 1)).map((amount) => ({
      tag: line.slice(0, tagEnd),
      amount,
    }));
  });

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
 * difference in every commodity at once. ledger allows one blank posting per
 * transaction, so each account a difference goes to gets its own transaction,
 * holding the places marked for it. Places left empty write nothing.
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
  for (const [targetAccount, places] of placesByAccount) {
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
