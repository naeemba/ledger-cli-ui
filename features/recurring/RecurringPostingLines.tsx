'use client';

import RecurringPostingLine from './RecurringPostingLine';
import {
  compileRecurringPostings,
  placeErrors,
  withAddedPosting,
  withoutPosting,
  type PostingRow,
} from './recurringPostings';
import { Button } from '@/components/ui/button';
import type { AccountRole } from '@/features/transactions/entry/types/accountRole';

type Props = {
  /** Starts each field's id: the budget form has lines of its own. */
  idPrefix?: string;
  postings: PostingRow[];
  onChange: (change: (current: PostingRow[]) => PostingRow[]) => void;
  baseCurrency: string;
  accounts: string[];
  entryRoles?: AccountRole[];
  accountPlaceholder: (index: number) => string;
  amountPlaceholder?: string;
  isAmountDerived: (index: number) => boolean;
  /** What the form says under its lines about how they are read. */
  hint: string;
  /** The server's refusals of the last save. */
  fieldErrors?: Record<string, string>;
};

/**
 * The lines of a recurring or budget form, the button that adds one, and the
 * server's refusals: each under the line it is about, the rest listed after.
 */
const RecurringPostingLines = ({
  idPrefix,
  postings,
  onChange,
  baseCurrency,
  accounts,
  entryRoles,
  accountPlaceholder,
  amountPlaceholder,
  isAmountDerived,
  hint,
  fieldErrors,
}: Props) => {
  const compiled = compileRecurringPostings(postings);
  const { byLine, unplaced } = placeErrors(
    fieldErrors,
    compiled.ok ? compiled.lines : null
  );
  const updatePosting = (index: number, patch: Partial<PostingRow>) =>
    onChange((current) =>
      current.map((posting, otherIndex) =>
        otherIndex === index ? { ...posting, ...patch } : posting
      )
    );

  return (
    <div className="space-y-2">
      {postings.map((posting, index) => (
        <RecurringPostingLine
          key={posting.id ?? index}
          idPrefix={idPrefix}
          index={index}
          posting={posting}
          accounts={accounts}
          entryRoles={entryRoles}
          accountPlaceholder={accountPlaceholder(index)}
          amountPlaceholder={amountPlaceholder}
          error={byLine.get(index)}
          amountDerived={isAmountDerived(index)}
          onChange={(patch) => updatePosting(index, patch)}
          onRemove={
            postings.length > 2
              ? () => onChange((current) => withoutPosting(current, index))
              : null
          }
        />
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          onChange((current) => withAddedPosting(current, baseCurrency))
        }
      >
        Add posting
      </Button>
      <p className="text-muted-foreground text-xs">{hint}</p>
      {unplaced.map(([field, message]) => (
        <p key={field} className="text-destructive text-sm">
          {field}: {message}
        </p>
      ))}
    </div>
  );
};

export default RecurringPostingLines;
