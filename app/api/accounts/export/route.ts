import { accountsCsv, accountsExportArgs } from '@/lib/accounts/csv';
import { requireUser } from '@/lib/auth/require-user';
import { csvDownload } from '@/lib/csv';
import { createLogger } from '@/lib/log';
import { getBaseCurrency } from '@/lib/settings';
import runLedger from '@/utils/runLedger';
import { NextResponse } from 'next/server';

const log = createLogger('export');

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  await requireUser();
  try {
    const base = await getBaseCurrency();
    const stdout = await runLedger(accountsExportArgs(base), {
      sortByDate: false,
    });
    return csvDownload(accountsCsv(stdout), 'accounts');
  } catch (e) {
    log.error({ err: e }, 'accounts export failed');
    return NextResponse.json(
      { error: 'Could not export accounts' },
      { status: 500 }
    );
  }
}
