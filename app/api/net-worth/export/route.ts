import { requireUser } from '@/lib/auth/require-user';
import { csvDownload } from '@/lib/csv';
import { createLogger } from '@/lib/log';
import { netWorthRowsToCsv } from '@/lib/netWorth/csv';
import { loadNetWorthRows } from '@/lib/netWorth/load';
import { getBaseCurrency } from '@/lib/settings';
import { NextResponse } from 'next/server';

const log = createLogger('export');

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  await requireUser();
  try {
    const base = await getBaseCurrency();
    return csvDownload(
      netWorthRowsToCsv(await loadNetWorthRows(base), base),
      'net-worth'
    );
  } catch (e) {
    log.error({ err: e }, 'net-worth export failed');
    return NextResponse.json(
      { error: 'Could not export net worth' },
      { status: 500 }
    );
  }
}
