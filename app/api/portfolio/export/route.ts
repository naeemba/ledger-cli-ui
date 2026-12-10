import {
  holdingsCsvArgs,
  parseHoldingsCsvRows,
} from '@/features/portfolio/parsePortfolio';
import { requireUser } from '@/lib/auth/require-user';
import { getHoldingsArgs } from '@/lib/commodities/assetArgs';
import { csvDownload } from '@/lib/csv';
import { createLogger } from '@/lib/log';
import { portfolioRowsToCsv } from '@/lib/portfolio/csv';
import { getBaseCurrency } from '@/lib/settings';
import runLedger from '@/utils/runLedger';
import { NextResponse } from 'next/server';

const log = createLogger('export');

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  await requireUser();

  try {
    const [base, holdings] = await Promise.all([
      getBaseCurrency(),
      getHoldingsArgs(),
    ]);
    const stdout = await runLedger(holdingsCsvArgs(holdings, base));
    const rows = parseHoldingsCsvRows(stdout);
    return csvDownload(portfolioRowsToCsv(rows, base), 'portfolio');
  } catch (e) {
    log.error({ err: e }, 'portfolio export failed');
    return NextResponse.json(
      { error: 'Could not export portfolio' },
      { status: 500 }
    );
  }
}
