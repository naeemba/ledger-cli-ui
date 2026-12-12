import { requireUser } from '@/lib/auth/require-user';
import { csvDownload } from '@/lib/csv';
import { createLogger } from '@/lib/log';
import { payeesCsv } from '@/lib/payees/csv';
import { payeeByCommodityArgs } from '@/lib/payees/parse';
import { getBaseCurrency } from '@/lib/settings';
import { parseISODateStrict } from '@/utils/date';
import runLedger from '@/utils/runLedger';
import { type NextRequest, NextResponse } from 'next/server';

const log = createLogger('export');

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest): Promise<Response> {
  await requireUser();
  const sp = req.nextUrl.searchParams;

  try {
    const start = parseISODateStrict(sp.get('start'));
    const end = parseISODateStrict(sp.get('end'));
    const base = await getBaseCurrency();
    const stdout = await runLedger(payeeByCommodityArgs(base, start, end), {
      sortByDate: false,
    });
    return csvDownload(payeesCsv(stdout), 'payees');
  } catch (e) {
    if (e instanceof RangeError) {
      return NextResponse.json(
        { error: 'Invalid date range' },
        { status: 400 }
      );
    }
    log.error({ err: e }, 'payees export failed');
    return NextResponse.json(
      { error: 'Could not export payees' },
      { status: 500 }
    );
  }
}
