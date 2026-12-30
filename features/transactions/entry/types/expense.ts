import type { DraftState } from '../draftReducer';
import { classifyAccount, isFundingRole } from './accountRole';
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

export type ExpenseFields = HeaderFields & {
  amount: string;
  currency: string;
  paidFrom: string;
  spentOn: string;
  extraItems: ExtraItem[];
};

export const expenseAdapter: TransactionTypeAdapter<ExpenseFields> = {
  id: 'expense',
  label: 'Expense',
  icon: '🛒',
  emptyFields: (ctx: TypeContext): ExpenseFields => ({
    date: '',
    payee: '',
    status: 'none',
    note: '',
    amount: '',
    currency: ctx.defaultCurrency,
    paidFrom: '',
    spentOn: '',
    extraItems: [],
  }),
  compile: (f, _ctx): DraftState => {
    const base = {
      account: f.spentOn,
      amount: f.amount,
      currency: f.currency,
      origin: MAIN_LINE,
    };
    const extras = extraItemPostings(f.extraItems);
    if (extras.length === 0) {
      return compileWithPostingParts(f, [
        base,
        {
          account: f.paidFrom,
          amount: negateAmount(f.amount),
          currency: f.currency,
          origin: PAYING_LINE,
        },
      ]);
    }
    const items = [base, ...extras];
    return compileWithPostingParts(f, [
      ...items,
      ...balancingPostings(f.paidFrom, items),
    ]);
  },
  detect: (draft): ExpenseFields | null => {
    const postings = draft.postings;
    if (postings.length < 2) return null;
    if (postings.some((p) => p.cost || isBalanceAssignment(p))) return null;
    const expensePostings = postings.filter(
      (p) => classifyAccount(p.account) === 'expense'
    );
    const payingPostings = postings.filter((p) =>
      isFundingRole(classifyAccount(p.account))
    );
    if (expensePostings.length + payingPostings.length !== postings.length)
      return null;
    if (expensePostings.length < 1 || payingPostings.length < 1) return null;
    const paidFrom = singleAccount(payingPostings);
    if (!paidFrom) return null;
    const balanceKind = computeBalance(postings).kind;
    if (balanceKind !== 'balanced' && balanceKind !== 'auto-balance')
      return null;
    const [base, ...extras] = expensePostings;
    if (base.amount === '' || !(Number(base.amount) > 0)) return null;
    return {
      ...headerOf(draft, [base, payingPostings[0], ...extras]),
      amount: absAmount(base.amount),
      currency: base.currency,
      paidFrom,
      spentOn: base.account,
      extraItems: toExtraItems(extras),
    };
  },
};
