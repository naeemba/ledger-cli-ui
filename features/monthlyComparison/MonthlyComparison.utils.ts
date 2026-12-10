import { loadCashFlow, type CashFlowRow } from '@/lib/monthly/parse';
import runLedger from '@/utils/runLedger';

export type { CashFlowRow };

export const getCashFlow = (currency: string): Promise<CashFlowRow[]> =>
  loadCashFlow((args) => runLedger(args, { sortByDate: false }), currency);
