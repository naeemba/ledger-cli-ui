// features/transactions/entry/types/fixBalance.ts
import type { DraftState } from '../draftReducer';
import { isSameAccount } from './accountRole';
import {
  type HeaderFields,
  type TransactionTypeAdapter,
  type TypeContext,
  compileWithPostingParts,
  headerOf,
  MAIN_LINE,
  PAYING_LINE,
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
  isSameAccount(f.account, f.differenceAccount)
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
        origin: MAIN_LINE,
      },
      {
        account: f.differenceAccount,
        amount: '',
        currency: '',
        origin: PAYING_LINE,
      },
    ]),
  refusal: (draft) => {
    const fix = fixBalanceAdapter.detect(draft);
    return fix && differenceAccountRefusal(fix);
  },
  detect: (draft): FixBalanceFields | null => {
    if (draft.postings.length !== 2) return null;
    // Read by position: compile writes the balance line first, so an entry
    // with its lines the other way round would be swapped on save.
    const [asserted, difference] = draft.postings;
    if (!isBalanceAssignment(asserted) || !asserted.assertion) return null;
    if (difference.amount !== '' || difference.assertion || difference.cost)
      return null;
    return {
      ...headerOf(draft, [asserted, difference]),
      account: asserted.account,
      targetAmount: asserted.assertion.amount,
      targetCurrency: asserted.assertion.currency,
      differenceAccount: difference.account,
    };
  },
};
