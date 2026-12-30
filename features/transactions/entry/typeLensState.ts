// features/transactions/entry/typeLensState.ts
import type { DraftState } from './draftReducer';
import { isEmptyDraft } from './typeForms/isEmptyDraft';
import { fixBalanceAdapter } from './types/fixBalance';
import { detectType, TYPE_ADAPTERS } from './types/registry';
import {
  balanceChecks,
  type CheckedLine,
  typeChangeBalanceCheckMessage,
} from '@/lib/transactions/balanceChecks';
import { type Posting, postingsMatch } from '@/lib/transactions/posting';

/** What the Types tab last showed: the open form's type, and the lines. */
export type ShownType = {
  type: string | null;
  postings: readonly Posting[];
  /** The type whose form wrote `postings`; null when none on this tab did.
   *  Looking at another type changes `type` but not this. */
  writtenBy: string | null;
};

/** The type whose form wrote the draft's lines when the Types tab last closed. */
export const writerOfLines = (
  draft: DraftState,
  lastShown: ShownType | null
): string | null =>
  lastShown && postingsMatch(lastShown.postings, draft.postings)
    ? lastShown.writtenBy
    : null;

/**
 * Whether the Types tab is reopening on an entry whose checked amount another
 * type's form left blank. Its lines are the same as a Fix balance entry's, so
 * detection alone would open that form and let the entry save.
 */
export const reopensBlankedEntry = (
  draft: DraftState,
  writtenBy: string | null
): boolean =>
  writtenBy !== null &&
  writtenBy !== fixBalanceAdapter.id &&
  fixBalanceAdapter.detect(draft) !== null;

/**
 * The type to preselect when the Types tab first mounts for a draft. A
 * recognized draft seeds its detected type so that editing it in the guided
 * form keeps the form open even if a mid-edit draft briefly stops matching.
 * A fresh (empty) draft preselects the first type so the tab opens with a
 * type already active instead of nothing selected: `emptyType` when given,
 * else the first.
 */
export const initialPickForDraft = (
  draft: DraftState,
  emptyType?: string | null
): string | null =>
  detectType(draft)?.id ??
  (isEmptyDraft(draft) ? (emptyType ?? TYPE_ADAPTERS[0].id) : null);

/**
 * Decide what the Types tab shows for the current draft and the type the user
 * is working in (`picked`).
 *
 * `chipsDisabled` — and, with it, the "doesn't map to a quick type" notice —
 * fires only for an unrecognized draft the user has *not* engaged: no type is
 * picked, the draft is non-empty, and nothing detects. Once a type is picked,
 * the guided form owns the draft, so a partially filled (thus undetectable)
 * draft must not collapse the form.
 */
export const resolveTypeLensState = (
  draft: DraftState,
  picked: string | null
): { selectedId: string | null; chipsDisabled: boolean } => {
  const detected = detectType(draft);
  const selectedId = picked ?? detected?.id ?? null;
  const chipsDisabled =
    picked === null && !isEmptyDraft(draft) && detected === null;
  return { selectedId, chipsDisabled };
};

/**
 * Why the user may not switch to type `id`: the new type's form rebuilds
 * every posting, so a balance check on one would be dropped. The entry's
 * starting checks count too, so moving a checked line away first does not
 * clear the way. Comments are fine to move; they land on the note. Picking
 * the type already shown changes nothing.
 */
export const typeChangeRefusal = (
  id: string,
  selectedId: string | null,
  draft: DraftState,
  startingPostings: readonly CheckedLine[] = []
): string | null => {
  if (id === selectedId) return null;
  const [check] = [
    ...balanceChecks(startingPostings),
    ...balanceChecks(draft.postings),
  ];
  return check ? typeChangeBalanceCheckMessage(check) : null;
};
