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
export const ownBalancesArgs = (
  display: string,
  ...selection: string[]
): string[] => [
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
export const SHOWN_AMOUNT = 'scrub(amount)';

/**
 * Holds for an amount that is not zero, however small: a plain `amount` is
 * tested at its commodity's decimals. `scrub` joins lots of one commodity,
 * which `quantity` refuses apart.
 */
export const EXACT_AMOUNT = 'quantity(scrub(amount))';

/** Every posting `limit` picks, led by its value for `tag`. */
export const taggedPostingsArgs = (tag: string, limit: string): string[] => [
  'register',
  '--limit',
  limit,
  '--format',
  `%(tag("${tag}"))|${amountPartsFormat('display_amount')}`,
];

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
export const parseTaggedAmounts = (stdout: string) =>
  stdout.split('\n').flatMap((line) => {
    const tagEnd = line.indexOf('|');
    return parseLedgerAmounts(line.slice(tagEnd + 1)).map((amount) => ({
      tag: line.slice(0, tagEnd),
      amount,
    }));
  });
