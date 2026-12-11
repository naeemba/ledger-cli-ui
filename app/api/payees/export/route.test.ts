import { describe, it, expect, vi } from 'vitest';
import { GET } from './route';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';
import { NextRequest } from 'next/server';

// Routes `runLedger` to the real binary on the test's journal.
const ledger = vi.hoisted(() => ({
  run: async (_args: string[]): Promise<string> => '',
}));
vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) => ledger.run(args),
}));
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'user-1' }),
}));
vi.mock('@/lib/settings', () => ({ getBaseCurrency: async () => 'KIRT' }));

const exportPayees = (query: string) =>
  withLedgerJournal(SEVERAL_COMMODITIES_JOURNAL, async (run) => {
    ledger.run = run;
    const response = await GET(
      new NextRequest(`http://localhost/api/payees/export${query}`)
    );
    return { status: response.status, body: await response.text() };
  });

describe('GET /api/payees/export', () => {
  it('downloads the payees in the range as CSV', async () => {
    expect(await exportPayees('?start=2026-01-01&end=2026-01-31')).toEqual({
      status: 200,
      body: 'payee,amount,currency\nLunch,5 KIRT,KIRT\n',
    });
  });

  it('leaves out spending outside the range', async () => {
    expect(await exportPayees('?start=2026-02-01&end=2026-02-28')).toEqual({
      status: 200,
      body: 'payee,amount,currency\n',
    });
  });

  it('downloads every payee when no range is given', async () => {
    const { status, body } = await exportPayees('');
    expect(status).toBe(200);
    expect(body).toContain('Lunch');
  });

  it('refuses a malformed date with a 400', async () => {
    const { status } = await exportPayees('?start=not-a-date');
    expect(status).toBe(400);
  });
});
