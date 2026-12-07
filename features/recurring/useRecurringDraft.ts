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

/**
 * Runs `reset` once for each save the server reports as made. A form left
 * filled after its save is saved again by a second press of Save, and a
 * recurring entry saved twice is forecast twice.
 */
export const useResetAfterSave = (
  state: { ok: boolean } | null,
  reset: () => void
) => {
  const [handled, setHandled] = useState(state);
  if (state === handled) return;
  setHandled(state);
  if (state?.ok) reset();
};
