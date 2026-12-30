// features/transactions/entry/types/registry.ts
import type { DraftState } from '../draftReducer';
import {
  headerForOtherType,
  type HeaderFields,
  type TransactionTypeAdapter,
  type TypeContext,
} from './adapter';
import { exchangeAdapter } from './exchange';
import { expenseAdapter } from './expense';
import { fixBalanceAdapter } from './fixBalance';
import { incomeAdapter } from './income';
import { isSameEntry } from './sameEntry';
import { transferAdapter } from './transfer';
import {
  blankedBalanceCheckMessage,
  type CheckedLine,
  droppedBalanceCheck,
} from '@/lib/transactions/balanceChecks';
import { isBalanceAssignment, isBare } from '@/lib/transactions/posting';

export const TYPE_ADAPTERS: readonly TransactionTypeAdapter<unknown>[] = [
  expenseAdapter,
  incomeAdapter,
  transferAdapter,
  exchangeAdapter,
  fixBalanceAdapter,
] as TransactionTypeAdapter<unknown>[];

/**
 * The entry as this type's form shows it, or null unless the form writes it
 * back unchanged. A form has one line per role, so it would drop or merge a
 * line of some entries `detect` reads.
 */
const readAs = <F>(
  adapter: TransactionTypeAdapter<F>,
  draft: DraftState
): F | null => {
  const fields = adapter.detect(draft);
  if (!fields) return null;
  const compiled = adapter.compile(fields, { defaultCurrency: '' });
  return isSameEntry(draft.postings, compiled.postings) ? fields : null;
};

/**
 * The fields a type's form opens with: the entry's own when the form writes it
 * back unchanged, else empty ones under the entry's header.
 */
export const startingFields = <F extends HeaderFields>(
  adapter: TransactionTypeAdapter<F>,
  draft: DraftState,
  ctx: TypeContext
): F =>
  readAs(adapter, draft) ?? {
    ...adapter.emptyFields(ctx),
    ...headerForOtherType(draft),
  };

/**
 * The type whose form can show this entry and write it back unchanged. Any
 * other entry is left to the Form and Raw lenses.
 */
export const detectType = (
  draft: DraftState
): { id: string; fields: unknown } | null => {
  // A type form compiles an empty currency into the default one, so a bare
  // amount ("10") would save as `10 USD`. Leave it to the Form or Raw lens.
  if (draft.postings.some(isBare)) {
    return null;
  }
  for (const adapter of TYPE_ADAPTERS) {
    const fields = readAs(adapter, draft);
    if (fields) return { id: adapter.id, fields };
  }
  return null;
};

/**
 * Why a typed form's entry cannot be saved: a posting kept its balance check
 * but the form left its amount blank. Every type but Fix balance turns away a
 * balance assignment, so a new one in its entry is always a line whose amount
 * the form blanked. An assignment the entry started with is not the form's
 * doing.
 */
export const blankedAssertion = (
  draft: DraftState,
  startingPostings: readonly CheckedLine[] = []
): string | null => {
  const assignedAtStart = new Set(
    startingPostings.filter(isBalanceAssignment).map((line) => line.account)
  );
  const blanked = draft.postings.find(
    (posting) =>
      isBalanceAssignment(posting) && !assignedAtStart.has(posting.account)
  );
  return blanked?.assertion
    ? blankedBalanceCheckMessage(blanked.assertion)
    : null;
};

/**
 * Why the Types tab's entry cannot be saved, given the type its lines were
 * written as. The postings alone cannot tell: an income whose checked amount
 * was cleared has the same ones as a Fix balance entry. Lines written as no
 * type (null) came from Form or Raw, so no typed form blanked them.
 */
export const typeLensRefusal = (
  writtenBy: string | null,
  draft: DraftState,
  startingPostings: readonly CheckedLine[] = []
): string | null => {
  if (writtenBy === null) return null;
  const adapter = TYPE_ADAPTERS.find(({ id }) => id === writtenBy);
  // A fix is a balance assignment by design, so it blanked nothing.
  const isFix =
    writtenBy === fixBalanceAdapter.id &&
    fixBalanceAdapter.detect(draft) !== null;
  return (
    (isFix ? null : blankedAssertion(draft, startingPostings)) ??
    adapter?.refusal?.(draft) ??
    null
  );
};

/**
 * Why a typed form's entry cannot be saved: it blanked a checked amount, or
 * moved or removed a checked line (its kept parts say which lines had one).
 */
export const typedFormRefusal = (
  fields: HeaderFields,
  draft: DraftState
): string | null =>
  droppedBalanceCheck(fields.postingParts ?? [], draft.postings);
