import {
  registerFormat,
  splitRegisterRows,
} from '@/features/transactions/row/registerRows';
import { unquote } from '@/lib/commodities/blocks';

export type ReconcileRow = {
  date: string;
  payee: string;
  account: string;
  /** As the journal holds it, in its own commodity: `1.02845454 BTC`. */
  amount: string;
  /** The amount's commodity, from ledger, unquoted: `BTC`, `VANGUARD 500`. */
  commodity: string;
  /** Days since `date`, inclusive of today. */
  days: number;
  uid?: string;
};

const LEADING_FIELDS = ['%D', '%P', '%A', '%t', '%(commodity(scrub(amount)))'];

/**
 * The register behind the reconcile page and its export: uncleared postings,
 * oldest first (`--sort date`), run by `loadReconcileRows`. No `-X`: a posting
 * is ticked off against a statement or a wallet in the commodity it was entered
 * in, and converting it makes the figure move with the price and adds
 * `<Adjustment>` rows.
 */
export const RECONCILE_REGISTER_ARGS = [
  'reg',
  '--uncleared',
  '--sort',
  'date',
  '--format',
  registerFormat(LEADING_FIELDS),
];

/**
 * Parses the {@link RECONCILE_REGISTER_ARGS} output into typed rows, dropping
 * malformed lines. Row order is ledger's (oldest-first) — no JS re-sort. `now`
 * is injected so the `days` field is deterministic in tests.
 */
export const parseReconcileRows = (
  stdout: string,
  now: number = Date.now()
): ReconcileRow[] =>
  splitRegisterRows(stdout, LEADING_FIELDS.length).map(({ cols, uid }) => {
    const [date, payee, account, amount, commodity] = cols;
    const days = Math.floor((now - new Date(date).getTime()) / 86_400_000);
    return {
      date,
      payee,
      account,
      amount,
      commodity: unquote(commodity),
      days,
      uid,
    };
  });
