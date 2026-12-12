import { describe, it, expect, vi } from 'vitest';
import { GET } from './route';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';
import { NextRequest } from 'next/server';

// Routes `runLedger` to the real binary on the test's journal, keeping its
// default `--sort -date`.
const ledger = vi.hoisted(() => ({
  run: async (_args: string[]): Promise<string> => '',
}));
vi.mock('@/utils/runLedger', () => ({
  default: (args: string[], options?: { sortByDate?: boolean }) =>
    ledger.run(
      options?.sortByDate === false ? args : [...args, '--sort', '-date']
    ),
}));
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'user-1' }),
}));
vi.mock('@/lib/settings', () => ({ getBaseCurrency: async () => 'KIRT' }));

const exportPeriodicBalance = (query: string) =>
  withLedgerJournal(SEVERAL_COMMODITIES_JOURNAL, async (run) => {
    ledger.run = run;
    const response = await GET(
      new NextRequest(`http://localhost/api/balance/periodic/export${query}`)
    );
    return { status: response.status, body: await response.text() };
  });

describe('GET /api/balance/periodic/export', () => {
  it('downloads the spend per account in the range as CSV', async () => {
    expect(
      await exportPeriodicBalance('?start=2026-01-01&end=2026-01-31')
    ).toEqual({
      status: 200,
      body: 'account,spend,currency\nExpenses:Food,5 KIRT,KIRT\n',
    });
  });

  it('leaves out spending outside the range', async () => {
    expect(
      await exportPeriodicBalance('?start=2026-02-01&end=2026-02-28')
    ).toEqual({
      status: 200,
      body: 'account,spend,currency\n',
    });
  });

  it('refuses a request with no range with a 400', async () => {
    expect((await exportPeriodicBalance('')).status).toBe(400);
  });
});
