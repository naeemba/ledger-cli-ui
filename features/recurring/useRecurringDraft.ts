import { type FormEvent, useState } from 'react';
import { buildRecurringDraft } from './recurringPostings';

/**
 * The draft a recurring or budget form posts, and the stopping of a save it
 * cannot make: the refusal is shown from the save that was stopped until the
 * form's lines change.
 */
export const useRecurringDraft = (
  ...draftOf: Parameters<typeof buildRecurringDraft>
) => {
  const [saveError, setSaveError] = useState<string | null>(null);
  const { draft, error } = buildRecurringDraft(...draftOf);
  return {
    draft,
    saveError,
    clearSaveError: () => setSaveError(null),
    onSubmit: (event: FormEvent) => {
      setSaveError(error);
      if (error) event.preventDefault();
    },
  };
};
