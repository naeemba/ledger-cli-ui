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
  /**
   * Why an entry last written as this type cannot be saved. The entry may be
   * one `detect` turns away: the form writes the draft while still being
   * filled in.
   */
  refusal?: (draft: DraftState) => string | null;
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

/** The note with the comments of parts no posting took, one per line. */
const noteWithComments = (
  note: string,
  parts: readonly PostingParts[]
): string =>
  [note, ...parts.flatMap((part) => part.comment ?? [])]
    .filter(Boolean)
    .join('\n');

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
      (posting, index) => free(index) && posting.account === part.account
    );
    if (index === -1) renamed.push(part);
    else placed[index] = part;
  }
  const leftOver: PostingParts[] = [];
  for (const part of renamed) {
    const index = postings.findIndex(
      (posting, index) => free(index) && !accountsBefore.has(posting.account)
    );
    if (index === -1) leftOver.push(part);
    else placed[index] = part;
  }
  return { placed, leftOver };
};

/**
 * The entry a typed form compiles to, with each kept part back on its posting
 * (see {@link placeParts}). A comment follows its posting to a new account.
 * An assertion stays only on its own account. On a blank posting it stays
 * too, so no lens loses it: the entry then cannot be saved until the person
 * gives the line an amount or removes the check (see `blankedAssertion` in
 * registry.ts and the edit path's own refusal). A comment whose posting the form removed
 * lands on the entry's note rather than being dropped.
 */
export const compileWithPostingParts = (
  f: HeaderFields,
  postings: readonly Posting[]
): DraftState => {
  const { placed, leftOver } = placeParts(f, postings);
  const kept = postings.map((posting, index) => {
    const part = placed[index];
    if (!part || !hasParts(part)) return posting;
    const keepAssertion =
      part.account === posting.account && !posting.assertion;
    return {
      ...posting,
      ...carryAnnotations({
        comment: part.comment,
        assertion: keepAssertion ? part.assertion : undefined,
      }),
    };
  });
  const note = noteWithComments(f.note, leftOver);
  return Transaction.fromHeader(
    { date: f.date, payee: f.payee, status: f.status, note, uid: f.uid },
    kept
  );
};

/**
 * The header a form for a type other than the detected one starts from. Its
 * postings play other roles, so no part is paired with them: each comment
 * goes to the entry's note instead.
 */
export const headerForOtherType = (draft: DraftState): HeaderFields => {
  const { postingParts, note, ...header } = headerOf(draft);
  return { ...header, note: noteWithComments(note, postingParts ?? []) };
};
