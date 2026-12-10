import { loadReconcileRows } from '@/features/reconcile/loadReconcileRows';
import { requireUser } from '@/lib/auth/require-user';
import { csvDownload } from '@/lib/csv';
import { createLogger } from '@/lib/log';
import { reconcileRowsToCsv } from '@/lib/reconcile/csv';
import { NextResponse } from 'next/server';

const log = createLogger('export');

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  await requireUser();
  try {
    return csvDownload(
      reconcileRowsToCsv(await loadReconcileRows()),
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
