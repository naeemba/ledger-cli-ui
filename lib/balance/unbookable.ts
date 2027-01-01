import {
  EXACT_AMOUNT,
  ownBalancesArgs,
  parseLedgerAmounts,
  parseTaggedAmounts,
  SHOWN_AMOUNT,
  taggedPostingsArgs,
  type LedgerAmount,
} from './ledgerAmounts';
import { renderSymbol, unquote } from '@/lib/commodities/blocks';
import { quotedLedgerString } from '@/lib/ledger/valuation';
import type { TransactionDraft } from '@/lib/transactions/schema';

/** Each place the drafts check, with the balance typed for it. */
export const assignmentsOf = (drafts: TransactionDraft[]) =>
  drafts
    .flatMap((draft) => draft.postings)
    .flatMap(({ account, assertion }) =>
      assertion ? [{ account, ...assertion }] : []
    );

/**
 * Marks the transaction {@link typedBalances} adds to a preview. On each of
 * its postings the value is the posting's index, in the order ledger settles
 * the assignments.
 */
const TYPED_TAG = 'LedgeriaTypedBalance';

/** Leaves out {@link typedBalances}, and what automated transactions add to it. */
export const NOT_TYPED = `not has_tag("${TYPED_TAG}")`;

/**
 * The typed balances as virtual postings, for {@link unbookableArgs} to
 * subtract from. Goes last, after any drafts under preview: virtual postings
 * move no balance an assignment settles against. The transaction is tagged too,
 * which marks what the owner's automated transactions add to it.
 */
export const typedBalances = (
  drafts: TransactionDraft[]
): TransactionDraft => ({
  date: drafts[0].date,
  payee: 'Typed balances',
  status: 'none',
  note: `:${TYPED_TAG}:`,
  postings: assignmentsOf(drafts).map(
    ({ account, amount, currency }, index) => ({
      account: `(${account})`,
      amount,
      // A name typed bare that ledger must have quoted would fail every read.
      currency: renderSymbol(unquote(currency)),
      comment: `${TYPED_TAG}: ${index}`,
    })
  ),
});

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
 * with no declared format; that save raises the decimals, so the next save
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
