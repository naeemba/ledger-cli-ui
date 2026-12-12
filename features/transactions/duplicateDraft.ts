import type { LoadedTransaction } from './actions';
import { todayLocal } from './quickEntrySpecs';
import { withoutDatedAssertions } from '@/lib/transactions/posting';

/**
 * A copy starts dated today, unmarked, with no uid. Saving it goes through
 * create, which never sends a uid; clearing it here as well keeps the
 * original's uid out of the form.
 * It drops a balance assertion, as {@link withoutDatedAssertions} explains.
 */
export const asDuplicate = (loaded: LoadedTransaction): LoadedTransaction => ({
  ...loaded,
  draft: {
    ...loaded.draft,
    date: todayLocal(),
    status: 'none',
    uid: undefined,
    postings: withoutDatedAssertions(loaded.draft.postings),
  },
});
