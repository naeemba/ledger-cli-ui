// features/transactions/entry/types/exchange.ts
import type { DraftState } from '../draftReducer';
import { classifyAccount, isFundingRole, isSameAccount } from './accountRole';
import {
  type HeaderFields,
  type TransactionTypeAdapter,
  type TypeContext,
  compileWithPostingParts,
  headerOf,
} from './adapter';
import { absAmount } from './amount';
import {
  type ExtraItem,
  balancingPostings,
  extraItemPostings,
  singleAccount,
  toExtraItems,
} from './extraItems';
import { computeBalance } from '@/lib/transactions/balance';
import { isBalanceAssignment } from '@/lib/transactions/posting';

export type ExchangeFields = HeaderFields & {
  gaveAmount: string;
  gaveCurrency: string;
  gaveFrom: string;
  gotAmount: string;
  gotCurrency: string;
  gotInto: string;
  extraItems: ExtraItem[];
};

/**
 * Why an exchange cannot be saved: it swaps one currency for itself within one
 * account. Two currencies in one account are a real exchange, such as stock
 * bought with cash held at the same broker.
 */
export const exchangeAccountsRefusal = (
  f: Pick<
    ExchangeFields,
    'gaveFrom' | 'gaveCurrency' | 'gotInto' | 'gotCurrency'
  >
): string | null =>
  isSameAccount(f.gaveFrom, f.gotInto) &&
  f.gaveCurrency.trim() === f.gotCurrency.trim()
    ? 'Pick a different account or a different currency to receive.'
    : null;

export const exchangeAdapter: TransactionTypeAdapter<ExchangeFields> = {
  id: 'exchange',
  label: 'Exchange',
  icon: '💱',
  emptyFields: (ctx: TypeContext): ExchangeFields => ({
    date: '',
    payee: 'Currency exchange',
    status: 'none',
    note: '',
    gaveAmount: '',
    gaveCurrency: ctx.defaultCurrency,
    gaveFrom: '',
    gotAmount: '',
    gotCurrency: '',
    gotInto: '',
    extraItems: [],
  }),
  compile: (f, _ctx): DraftState => {
    const got = {
      account: f.gotInto,
      amount: f.gotAmount,
      currency: f.gotCurrency,
      cost: { amount: f.gaveAmount, currency: f.gaveCurrency },
    };
    const extras = extraItemPostings(f.extraItems);
    if (extras.length === 0) {
      return compileWithPostingParts(f, [
        got,
        {
          account: f.gaveFrom,
          amount: `-${absAmount(f.gaveAmount)}`,
          currency: f.gaveCurrency,
        },
      ]);
    }
    const items = [got, ...extras];
    return compileWithPostingParts(f, [
      ...items,
      ...balancingPostings(f.gaveFrom, items),
    ]);
  },
  // An exchange still being filled in does not detect, so its two sides are read
  // where compile puts them: the receiving line first, with what was given as
  // its cost, and the paying account last.
  refusal: (draft) =>
    exchangeAccountsRefusal(
      exchangeAdapter.detect(draft) ?? {
        gaveFrom: draft.postings.at(-1)?.account ?? '',
        gaveCurrency: draft.postings[0]?.cost?.currency ?? '',
        gotInto: draft.postings[0]?.account ?? '',
        gotCurrency: draft.postings[0]?.currency ?? '',
      }
    ),
  detect: (draft): ExchangeFields | null => {
    const postings = draft.postings;
    if (postings.length < 2) return null;
    if (postings.some(isBalanceAssignment)) return null;
    const costPostings = postings.filter((p) => p.cost);
    if (costPostings.length !== 1) return null;
    const got = costPostings[0];
    const cost = got.cost;
    if (!cost) return null;
    const rest = postings.filter((p) => p !== got);
    const expensePostings = rest.filter(
      (p) => classifyAccount(p.account) === 'expense'
    );
    const gavePostings = rest.filter((p) =>
      isFundingRole(classifyAccount(p.account))
    );
    if (expensePostings.length + gavePostings.length !== rest.length)
      return null;
    if (gavePostings.length < 1) return null;
    const gaveFrom = singleAccount(gavePostings);
    if (!gaveFrom) return null;
    if (got.amount === '' || !(Number(got.amount) > 0)) return null;
    const balanceKind = computeBalance(postings).kind;
    if (balanceKind !== 'balanced' && balanceKind !== 'auto-balance')
      return null;
    return {
      ...headerOf(draft),
      gaveAmount: cost.amount,
      gaveCurrency: cost.currency,
      gaveFrom,
      gotAmount: absAmount(got.amount),
      gotCurrency: got.currency,
      gotInto: got.account,
      extraItems: toExtraItems(expensePostings),
    };
  },
};
