import { z } from 'zod';
import { classifyAccount } from '@/features/transactions/entry/types/accountRole';
import {
  transactionDraftSchema,
  type TransactionDraft,
} from '@/lib/transactions/schema';

/**
 * The monthly check: the owner types the balance each of their places (wallets,
 * exchanges, bank accounts) shows, and one transaction of balance assignments
 * books whatever went missing to a single expense posting. ledger works out
 * every difference; this module only builds the transaction and parses what
 * ledger prints.
 */

export const DEFAULT_FEE_ACCOUNT = 'Expenses:Fees:MovingMoney';
const MONTHLY_CHECK_PAYEE = 'Monthly check';

/** Marks the candidate transaction in a preview run, so `reg` prints only it. */
export const PREVIEW_TAG = 'LedgeriaMonthlyCheckPreview';

const amountPartsFormat = (expression: string) =>
  `%(account)|%(quantity(scrub(${expression})))|%(commodity(scrub(${expression})))\n`;

/**
 * Every Assets account except receivables (money owed to the owner is not in
 * a place they can look at), one line per account and commodity it holds.
 * `--group-by commodity` splits a multi-commodity balance so each line's amount
 * is a single amount ledger can hand back as quantity and commodity.
 *
 * Each line is the account's own balance (`amount`), not its total with
 * sub-accounts (`display_total`): a balance assignment sets the own balance,
 * so listing the total would make `Assets:Bank` show its savings sub-account's
 * money too, and typing that number back would book it as a gain.
 * `--display amount` drops a parent whose own balance is zero: `--flat` keeps
 * it for its sub-accounts' money, and its empty row would have no commodity.
 */
export const BOOK_BALANCES_ARGS = [
  'balance',
  '^Assets',
  'and',
  'not',
  '^Assets:Receivable',
  '--flat',
  '--no-total',
  '--group-by',
  'commodity',
  '--display',
  'amount',
  '--format',
  amountPartsFormat('amount'),
];

/** Every posting ledger computed for the candidate transaction. */
export const PREVIEW_ARGS = [
  'register',
  '--limit',
  `has_tag("${PREVIEW_TAG}")`,
  '--format',
  amountPartsFormat('display_amount'),
];

/** One amount as ledger printed it: its account, quantity and commodity. */
export type LedgerAmount = {
  account: string;
  quantity: string;
  commodity: string;
};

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

/** A place's balance as the owner read it off its app; empty means unchecked. */
const checkedPlaceSchema = z.object({
  account: z.string(),
  commodity: z.string(),
  amount: z.string(),
});

/** What the page sends; parsed here since a server action takes any body. */
const monthlyCheckInputSchema = z.object({
  date: z.string(),
  feeAccount: z.string(),
  places: z.array(checkedPlaceSchema),
});

export type CheckedPlace = z.infer<typeof checkedPlaceSchema>;
export type MonthlyCheckInput = z.infer<typeof monthlyCheckInputSchema>;

/**
 * The one transaction the check writes: a balance assignment (`= CUR amt`,
 * blank amount) per place the owner typed, and one blank posting that takes
 * the difference in every commodity at once. Places left empty write nothing.
 */
export const buildMonthlyCheckDraft = (
  body: unknown
):
  | { ok: true; draft: TransactionDraft; feeAccount: string }
  | { ok: false; message: string } => {
  const parsedInput = monthlyCheckInputSchema.safeParse(body);
  if (!parsedInput.success) {
    return { ok: false, message: 'The check could not be read.' };
  }
  const input = parsedInput.data;
  const feeAccount = input.feeAccount.trim();
  if (classifyAccount(feeAccount) !== 'expense') {
    return {
      ok: false,
      message: 'The difference must go to an Expenses account.',
    };
  }
  const checked = input.places.filter((place) => place.amount.trim() !== '');
  if (checked.length === 0) {
    return { ok: false, message: 'Type the balance of at least one place.' };
  }
  const parsed = transactionDraftSchema.safeParse({
    date: input.date,
    payee: MONTHLY_CHECK_PAYEE,
    status: 'none',
    postings: [
      ...checked.map((place) => ({
        account: place.account,
        amount: '',
        currency: '',
        assertion: { amount: place.amount, currency: place.commodity },
      })),
      { account: feeAccount, amount: '', currency: '' },
    ],
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const row = issue.path[0] === 'postings' ? Number(issue.path[1]) : NaN;
    const place = checked[row];
    return {
      ok: false,
      message: place
        ? `${place.account} (${place.commodity}): ${issue.message}`
        : issue.message,
    };
  }
  return { ok: true, draft: parsed.data, feeAccount };
};

export type MonthlyCheckPreview = {
  /** What ledger moved in each place: its assigned amount, by commodity. */
  differences: LedgerAmount[];
  /** What ledger put on the expense posting, by commodity. */
  fees: LedgerAmount[];
  /** One line per place holding more than the books, when a fee is negative. */
  gains: string[];
};

const leafName = (account: string) => account.split(':').at(-1) ?? account;

const isNegative = (quantity: string) => quantity.startsWith('-');

/**
 * Splits ledger's postings for the candidate into the per-place differences
 * and the fee. A fee below zero means more money than the books expected; the
 * places that grew in that commodity are named, since the likely cause is an
 * income or conversion not entered yet.
 */
export const summarizePreview = (
  stdout: string,
  feeAccount: string
): MonthlyCheckPreview => {
  const postings = parseLedgerAmounts(stdout);
  const fees = postings.filter((posting) => posting.account === feeAccount);
  const differences = postings.filter(
    (posting) => posting.account !== feeAccount
  );
  const gains = fees
    .filter((fee) => isNegative(fee.quantity))
    .flatMap((fee) =>
      differences
        .filter(
          (difference) =>
            difference.commodity === fee.commodity &&
            !isNegative(difference.quantity)
        )
        .map(
          (difference) =>
            `${leafName(difference.account)} has ${difference.quantity} ${difference.commodity} more than your books. Probably an income or conversion you have not entered yet.`
        )
    );
  return { differences, fees, gains };
};
