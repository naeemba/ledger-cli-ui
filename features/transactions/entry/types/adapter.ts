import type { DraftState, DraftStatus } from '../draftReducer';
import { carryAnnotations } from '@/lib/transactions/carryAnnotations.util';
import { Transaction } from '@/lib/transactions/model';
import {
  type Annotation,
  isBalanceAssignment,
  type Posting,
} from '@/lib/transactions/posting';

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
const partOf = (posting: Posting): PostingParts => ({
  account: posting.account,
  ...carryAnnotations({
    comment: posting.comment,
    assertion: isBalanceAssignment(posting) ? undefined : posting.assertion,
  }),
});

const hasParts = (part: PostingParts): boolean =>
  Boolean(part.comment || part.assertion);

/**
 * The header a typed form keeps. When any posting has a part to keep, every
 * posting gets an entry, so a save can tell an account the form changed from
 * one the entry already had.
 */
export const headerOf = (draft: DraftState): HeaderFields => {
  const postingParts = draft.postings.map(partOf);
  return {
    date: draft.date,
    payee: draft.payee,
    status: draft.status,
    note: draft.note,
    uid: draft.uid,
    ...(postingParts.some(hasParts) ? { postingParts } : {}),
  };
};

/**
 * Which kept part belongs on which compiled posting: the posting to the same
 * account, else, for a posting whose account the form changed, the next
 * posting to an account the entry did not have. Parts left over belonged to
 * a posting the form removed.
 */
const placeParts = (
  f: HeaderFields,
  postings: readonly Posting[]
): { placed: (PostingParts | undefined)[]; leftOver: PostingParts[] } => {
  const parts = f.postingParts ?? [];
  const accountsBefore = new Set(parts.map((part) => part.account));
  const placed: (PostingParts | undefined)[] = postings.map(() => undefined);
  const free = (index: number) => placed[index] === undefined;
  const renamed: PostingParts[] = [];
  for (const part of parts) {
    const index = postings.findIndex(
      (posting, i) => free(i) && posting.account === part.account
    );
    if (index === -1) renamed.push(part);
    else placed[index] = part;
  }
  const leftOver: PostingParts[] = [];
  for (const part of renamed) {
    const index = postings.findIndex(
      (posting, i) => free(i) && !accountsBefore.has(posting.account)
    );
    if (index === -1) leftOver.push(part);
    else placed[index] = part;
  }
  return { placed, leftOver };
};

const assertionText = (assertion: Annotation): string =>
  `= ${assertion.currency} ${assertion.amount}`;

/**
 * Why a save is refused: the form left blank the amount of a posting that has
 * a balance assertion. Written out, it would become a balance assignment, and
 * dropping it would lose the check, so the person decides in Raw.
 */
export const blankedAssertion = (
  f: HeaderFields,
  draft: DraftState
): string | null => {
  const { placed } = placeParts(f, draft.postings);
  const index = draft.postings.findIndex((posting, i) => {
    const part = placed[i];
    return (
      part?.assertion !== undefined &&
      part.account === posting.account &&
      posting.amount === ''
    );
  });
  const assertion = placed[index]?.assertion;
  if (!assertion) return null;
  return `This line has a balance check (${assertionText(assertion)}); give it an amount or remove the check in Raw`;
};

/**
 * The entry a typed form compiles to, with each kept part back on its posting
 * (see {@link placeParts}). A comment follows its posting to a new account.
 * An assertion stays only on its own account and only on a posting with an
 * amount: on a blank one it would be a balance assignment, so the save is
 * refused instead (see {@link blankedAssertion}). A comment whose posting the
 * form removed lands on the entry's note rather than being dropped.
 */
export const compileWithPostingParts = (
  f: HeaderFields,
  postings: readonly Posting[]
): DraftState => {
  const { placed, leftOver } = placeParts(f, postings);
  const kept = postings.map((posting, i) => {
    const part = placed[i];
    if (!part || !hasParts(part)) return posting;
    const keepAssertion =
      part.account === posting.account &&
      posting.amount !== '' &&
      !posting.assertion;
    return {
      ...posting,
      ...carryAnnotations({
        comment: part.comment,
        assertion: keepAssertion ? part.assertion : undefined,
      }),
    };
  });
  const note = [f.note, ...leftOver.flatMap((part) => part.comment ?? [])]
    .filter(Boolean)
    .join('\n');
  return Transaction.fromHeader(
    { date: f.date, payee: f.payee, status: f.status, note, uid: f.uid },
    kept
  );
};
