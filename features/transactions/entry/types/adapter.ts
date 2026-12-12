import type { DraftState, DraftStatus } from '../draftReducer';
import { carryAnnotations } from '@/lib/transactions/carryAnnotations.util';
import { Transaction } from '@/lib/transactions/model';
import { isBalanceAssignment, type Posting } from '@/lib/transactions/posting';

export type TypeContext = { defaultCurrency: string };

export type HeaderFields = {
  date: string;
  payee: string;
  status: DraftStatus;
  note: string;
  uid?: string;
  /**
   * What a typed form does not show of a posting, kept so a save writes it
   * back on that posting: its comment and its balance assertion.
   */
  postingParts?: PostingParts[];
};

export type PostingParts = Pick<Posting, 'account' | 'comment' | 'assertion'>;

export type TransactionTypeAdapter<F> = {
  id: string;
  label: string;
  icon: string;
  emptyFields: (ctx: TypeContext) => F;
  compile: (fields: F, ctx: TypeContext) => DraftState;
  detect: (draft: DraftState) => F | null;
};

// A balance assignment is no part to keep: a form that reads one (Fix
// balance) shows it as a field.
const partsOf = (posting: Posting): PostingParts[] => {
  const assertion = isBalanceAssignment(posting)
    ? undefined
    : posting.assertion;
  if (!posting.comment && !assertion) return [];
  return [
    {
      account: posting.account,
      ...carryAnnotations({ comment: posting.comment, assertion }),
    },
  ];
};

export const headerOf = (draft: DraftState): HeaderFields => {
  const postingParts = draft.postings.flatMap(partsOf);
  return {
    date: draft.date,
    payee: draft.payee,
    status: draft.status,
    note: draft.note,
    uid: draft.uid,
    ...(postingParts.length > 0 ? { postingParts } : {}),
  };
};

/**
 * The entry a typed form compiles to, with each kept part back on the first
 * posting to the same account. An assertion goes only on a posting with an
 * amount: on a blank one it would be a balance assignment, setting the amount.
 * A comment whose account the form changed lands on the entry's note rather
 * than being dropped.
 */
export const compileWithPostingParts = (
  f: HeaderFields,
  postings: readonly Posting[]
): DraftState => {
  const parts = [...(f.postingParts ?? [])];
  const kept = postings.map((posting) => {
    const index = parts.findIndex((part) => part.account === posting.account);
    if (index === -1) return posting;
    const [{ comment, assertion }] = parts.splice(index, 1);
    const keepAssertion =
      assertion && posting.amount !== '' && !posting.assertion;
    return {
      ...posting,
      ...carryAnnotations({
        comment,
        assertion: keepAssertion ? assertion : undefined,
      }),
    };
  });
  const note = [f.note, ...parts.flatMap((part) => part.comment ?? [])]
    .filter(Boolean)
    .join('\n');
  return Transaction.fromHeader(
    { date: f.date, payee: f.payee, status: f.status, note, uid: f.uid },
    kept
  );
};
