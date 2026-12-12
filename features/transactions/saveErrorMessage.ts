import type { TransactionActionState } from './actions';

/** The one line a failed save shows: the form error, else the first field's. */
export const saveErrorMessage = (result: TransactionActionState): string =>
  result.formError ??
  Object.values(result.fieldErrors ?? {})[0] ??
  'Could not save.';
