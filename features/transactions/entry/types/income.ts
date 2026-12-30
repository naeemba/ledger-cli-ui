import type { DraftState } from '../draftReducer';
import { classifyAccount, isMoneyRole } from './accountRole';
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

export type IncomeFields = HeaderFields & {
  amount: string;
  currency: string;
  receivedInto: string;
  from: string;
  extraItems: ExtraItem[];
};

export const incomeAdapter: TransactionTypeAdapter<IncomeFields> = {
  id: 'income',
  label: 'Income',
  icon: '💰',
  emptyFields: (ctx: TypeContext): IncomeFields => ({
    date: '',
    payee: '',
    status: 'none',
    note: '',
    amount: '',
    currency: ctx.defaultCurrency,
    receivedInto: '',
    from: '',
    extraItems: [],
  }),
  compile: (f, _ctx): DraftState => {
    const source = {
      account: f.from,
      amount: negateAmount(f.amount),
      currency: f.currency,
      origin: MAIN_LINE,
    };
    const extras = extraItemPostings(f.extraItems);
    if (extras.length === 0) {
      return compileWithPostingParts(f, [
        {
          account: f.receivedInto,
          amount: f.amount,
          currency: f.currency,
          origin: PAYING_LINE,
        },
        source,
      ]);
    }
    const items = [source, ...extras];
    return compileWithPostingParts(f, [
      ...balancingPostings(f.receivedInto, items),
      ...items,
    ]);
  },
  detect: (draft): IncomeFields | null => {
    const postings = draft.postings;
    if (postings.length < 2) return null;
    if (postings.some((p) => p.cost || isBalanceAssignment(p))) return null;
    const incomePostings = postings.filter(
      (p) => classifyAccount(p.account) === 'income'
    );
    const assetPostings = postings.filter((p) =>
      isMoneyRole(classifyAccount(p.account))
    );
    const expensePostings = postings.filter(
      (p) => classifyAccount(p.account) === 'expense'
    );
    if (
      incomePostings.length + assetPostings.length + expensePostings.length !==
      postings.length
    )
      return null;
    if (incomePostings.length !== 1 || assetPostings.length < 1) return null;
    const receivedInto = singleAccount(assetPostings);
    if (!receivedInto) return null;
    const balanceKind = computeBalance(postings).kind;
    if (balanceKind !== 'balanced' && balanceKind !== 'auto-balance')
      return null;
    const base = incomePostings[0];
    if (base.amount === '' || !(Number(base.amount) < 0)) return null;
    return {
      ...headerOf(draft, [base, assetPostings[0], ...expensePostings]),
      amount: absAmount(base.amount),
      currency: base.currency,
      receivedInto,
      from: base.account,
      extraItems: toExtraItems(expensePostings),
    };
  },
};
