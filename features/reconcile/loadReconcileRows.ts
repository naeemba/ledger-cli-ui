import {
  parseReconcileRows,
  RECONCILE_REGISTER_ARGS,
  type ReconcileRow,
} from './Reconcile.utils';
import runLedger from '@/utils/runLedger';

/** The reconcile page's rows, oldest first, for the page and its export. */
export const loadReconcileRows = async (): Promise<ReconcileRow[]> =>
  parseReconcileRows(
    // runLedger's own `--sort -date` would fight the args' `--sort date`.
    await runLedger(RECONCILE_REGISTER_ARGS, { sortByDate: false })
  );
