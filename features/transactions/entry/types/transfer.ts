import type { DraftState } from '../draftReducer';
import {
  classifyAccount,
  isFundingRole,
  isMoneyRole,
  isSameAccount,
} from './accountRole';
import {
  type HeaderFields,
  type TransactionTypeAdapter,
  type TypeContext,
  compileWithPostingParts,
  headerOf,
  MAIN_LINE,
  PAYING_LINE,
} from './adapter';
import { absAmount, negateAmount } from './amount';
import {
  type ExtraItem,
  balancingPostings,
  extraItemPostings,
  singleAccount,
  toExtraItems,
} from './extraItems';
import { computeBalance } from '@/lib/transactions/balance';
import { isBalanceAssignment } from '@/lib/transactions/posting';

export type TransferFields = HeaderFields & {
  amount: string;
  currency: string;
  from: string;
  to: string;
  extraItems: ExtraItem[];
};

/** Why a transfer cannot be saved: to its own account, it moves nothing. */
export const transferAccountsRefusal = (
  f: Pick<TransferFields, 'from' | 'to'>
): string | null =>
  isSameAccount(f.from, f.to) ? 'Source and destination must differ.' : null;

export const transferAdapter: TransactionTypeAdapter<TransferFields> = {
  id: 'transfer',
  label: 'Transfer',
  icon: '🔁',
  emptyFields: (ctx: TypeContext): TransferFields => ({
    date: '',
    payee: 'Transfer',
    status: 'none',
    note: '',
    amount: '',
    currency: ctx.defaultCurrency,
    from: '',
    to: '',
    extraItems: [],
  }),
  compile: (f, _ctx): DraftState => {
    const to = {
      account: f.to,
      amount: f.amount,
      currency: f.currency,
      origin: MAIN_LINE,
    };
    const extras = extraItemPostings(f.extraItems);
    if (extras.length === 0) {
      return compileWithPostingParts(f, [
        to,
        {
          account: f.from,
          amount: negateAmount(f.amount),
          currency: f.currency,
          origin: PAYING_LINE,
        },
      ]);
    }
    const items = [to, ...extras];
    return compileWithPostingParts(f, [
      ...items,
      ...balancingPostings(f.from, items),
    ]);
  },
  // detect turns away a transfer to its own account, so the accounts are read
  // where compile puts them: the destination first, the source last.
  refusal: (draft) =>
    transferAdapter.detect(draft)
      ? null
      : transferAccountsRefusal({
          from: draft.postings.at(-1)?.account ?? '',
          to: draft.postings[0]?.account ?? '',
        }),
  detect: (draft): TransferFields | null => {
    const postings = draft.postings;
    if (postings.length < 2) return null;
    if (postings.some((p) => p.cost || isBalanceAssignment(p))) return null;
    const fundingPostings = postings.filter((p) =>
      isFundingRole(classifyAccount(p.account))
    );
    const expensePostings = postings.filter(
      (p) => classifyAccount(p.account) === 'expense'
    );
    if (fundingPostings.length + expensePostings.length !== postings.length)
      return null;
    if (fundingPostings.length < 2) return null;
    const balanceKind = computeBalance(postings).kind;
    if (balanceKind !== 'balanced' && balanceKind !== 'auto-balance')
      return null;
    const positives = fundingPostings.filter((p) => Number(p.amount) > 0);
    if (positives.length !== 1) return null;
    const to = positives[0];
    // Equity only ever funds a transfer: money moved into it is an owner's
    // draw or a liability's opening entry, not a move between your own
    // accounts. An asset's opening entry takes money out of equity, so it
    // opens here (openingEntryRoundTrip.test.ts).
    if (!isMoneyRole(classifyAccount(to.account))) return null;
    // `from` is the other funding account. Its amount may be blank —
    // ledger auto-balances the outflow — so identify it by account, not by
    // sign (a `< 0` filter would miss the amount-less balancing posting).
    const fromPostings = fundingPostings.filter(
      (p) => p.account !== to.account
    );
    const from = singleAccount(fromPostings);
    if (!from || from === to.account) return null;
    return {
      ...headerOf(draft, [to, fromPostings[0], ...expensePostings]),
      amount: absAmount(to.amount),
      currency: to.currency,
      from,
      to: to.account,
      extraItems: toExtraItems(expensePostings),
    };
  },
};
