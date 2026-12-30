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

export const hasParts = (part: PostingParts): boolean =>
  Boolean(part.comment || part.assertion);

/**
 * Where a typed form's main and paying lines sit in `postingParts`; the extra
 * items follow them. `headerOf` takes its lines in this order.
 */
export const MAIN_LINE = 0;
export const PAYING_LINE = 1;
export const FIRST_EXTRA_LINE = 2;

/**
 * A line a form compiles, with the index in `postingParts` of the line it was
 * read from. A line the form added has none.
 */
export type TracedPosting = Posting & { origin?: number };

/**
 * The header a typed form keeps. `lines` are the entry's postings the form
 * reads, in the order of {@link MAIN_LINE}; any it leaves out come last, so
 * their parts are still accounted for on save.
 */
export const headerOf = (
  draft: DraftState,
  lines: readonly Posting[]
): HeaderFields => {
  const postingParts = [
    ...lines,
    ...draft.postings.filter((posting) => !lines.includes(posting)),
  ].map(partOf);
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
 * The index in `parts` each line was read from. Only an extra item can lack an
 * `origin`; one removed and added again takes back the part it left, found by
 * account among the parts after the main and paying lines. Those two are never
 * looked up by account: an exchange can pay and receive in one.
 */
const originsOf = (
  lines: readonly TracedPosting[],
  parts: readonly PostingParts[]
): (number | undefined)[] => {
  const taken = new Set(lines.map((line) => line.origin));
  return lines.map((line) => {
    if (line.origin !== undefined) return line.origin;
    const index = parts.findIndex(
      (part, index) =>
        index >= FIRST_EXTRA_LINE &&
        !taken.has(index) &&
        part.account === line.account
    );
    if (index === -1) return undefined;
    taken.add(index);
    return index;
  });
};

/**
 * The entry a typed form compiles to, with each kept part back on the line it
 * was read from (see {@link originsOf}). A comment follows its line to a new
 * account. An assertion stays only on its own account. On a blank posting it
 * stays too, so no lens loses it: the entry then cannot be saved until the
 * person gives the line an amount or removes the check (see `blankedAssertion`
 * in registry.ts and the edit path's own refusal). A comment whose line the
 * form removed lands on the entry's note rather than being dropped.
 */
export const compileWithPostingParts = (
  f: HeaderFields,
  lines: readonly TracedPosting[]
): DraftState => {
  const parts = f.postingParts ?? [];
  const origins = originsOf(lines, parts);
  const kept = lines.map(({ origin: _origin, ...posting }, index) => {
    const origin = origins[index];
    const part = origin === undefined ? undefined : parts[origin];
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
  const leftOver = parts.filter((_, index) => !origins.includes(index));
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
  const { postingParts, note, ...header } = headerOf(draft, draft.postings);
  return { ...header, note: noteWithComments(note, postingParts ?? []) };
};
