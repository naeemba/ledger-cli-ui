// features/transactions/entry/types/fixBalance.ts
import type { DraftState } from '../draftReducer';
import {
  type HeaderFields,
  type TransactionTypeAdapter,
  type TypeContext,
  compileWithPostingParts,
  headerOf,
} from './adapter';
import { isBalanceAssignment } from '@/lib/transactions/posting';

export const ADJUSTMENTS_ACCOUNT = 'Equity:Adjustments';

export type FixBalanceFields = HeaderFields & {
  account: string;
  targetAmount: string;
  targetCurrency: string;
  differenceAccount: string;
};

/**
 * Why a fix cannot book its difference: back on the account being fixed,
 * ledger accepts the entry but the balance never moves.
 */
export const differenceAccountRefusal = (
  f: Pick<FixBalanceFields, 'account' | 'differenceAccount'>
): string | null =>
  f.account.trim() !== '' && f.account.trim() === f.differenceAccount.trim()
    ? 'The account being fixed and the one its difference goes to must differ.'
    : null;

export const fixBalanceAdapter: TransactionTypeAdapter<FixBalanceFields> = {
  id: 'fix-balance',
  label: 'Fix balance',
  icon: '⚖️',
  emptyFields: (ctx: TypeContext): FixBalanceFields => ({
    date: '',
    payee: 'Balance adjustment',
    status: 'none',
    note: '',
    account: '',
    targetAmount: '',
    targetCurrency: ctx.defaultCurrency,
    differenceAccount: ADJUSTMENTS_ACCOUNT,
  }),
  compile: (f, _ctx): DraftState =>
    compileWithPostingParts(f, [
      {
        account: f.account,
        amount: '',
        currency: '',
        assertion: { amount: f.targetAmount, currency: f.targetCurrency },
      },
      { account: f.differenceAccount, amount: '', currency: '' },
    ]),
  detect: (draft): FixBalanceFields | null => {
    if (draft.postings.length !== 2) return null;
    const asserted = draft.postings.find(isBalanceAssignment);
    const difference = draft.postings.find(
      (p) => p.amount === '' && !p.assertion && !p.cost
    );
    if (!asserted?.assertion || !difference) return null;
    return {
      ...headerOf(draft),
      account: asserted.account,
      targetAmount: asserted.assertion.amount,
      targetCurrency: asserted.assertion.currency,
      differenceAccount: difference.account,
    };
  },
};
