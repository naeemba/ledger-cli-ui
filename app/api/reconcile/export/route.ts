import {
  parseReconcileRows,
  RECONCILE_REGISTER_ARGS,
} from '@/features/reconcile/Reconcile.utils';
import { requireUser } from '@/lib/auth/require-user';
import { csvDownload } from '@/lib/csv';
import { createLogger } from '@/lib/log';
import { reconcileRowsToCsv } from '@/lib/reconcile/csv';
import runLedger from '@/utils/runLedger';
import { NextResponse } from 'next/server';

const log = createLogger('export');

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  await requireUser();
  try {
    const stdout = await runLedger(RECONCILE_REGISTER_ARGS, {
      sortByDate: false,
    });
    return csvDownload(
      reconcileRowsToCsv(parseReconcileRows(stdout)),
      'reconcile'
    );
  } catch (e) {
    log.error({ err: e }, 'reconcile export failed');
    return NextResponse.json(
      { error: 'Could not export reconcile rows' },
      { status: 500 }
    );
  }
}
