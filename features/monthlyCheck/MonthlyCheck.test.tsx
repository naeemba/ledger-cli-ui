// @vitest-environment happy-dom
import { promises as fs } from 'fs';
import { afterEach, expect, it, vi } from 'vitest';
import MonthlyCheck from './MonthlyCheck';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

const layout = vi.hoisted(() => ({ mainPath: '' }));

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'alice' }),
}));
vi.mock('@/lib/journal', () => ({
  journalRepository: {
    pullAndResolveLayout: async () => ({ fingerprint: 'f', layout }),
    readFile: (file: string) => fs.readFile(file, 'utf8'),
  },
}));
vi.mock('@/lib/settings', () => ({
  userSettingRepository: { get: async () => null },
}));
vi.mock('@/lib/transactions/suggestions', () => ({
  getAccountSuggestions: async () => [],
}));
vi.mock('./actions', () => ({}));
vi.mock('next/navigation', () => {
  const router = { replace: vi.fn() };
  return { useRouter: () => router };
});

const JOURNAL = `2026/11/01 Opening
    Assets:Bank                      USD 100
    Assets:Old Wallet                USD 40
    Equity:Opening

2026/12/05 Empty the old wallet
    Assets:Bank                      USD 40
    Assets:Old Wallet
`;

afterEach(() => {
  vi.useRealTimers();
});

/** Each row's place, commodity and Books on the page at `?date=`. */
const rowsOn = async (date?: string) => {
  const unmount = await renderInDom(await MonthlyCheck({ date }));
  const rows = screen
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      [...row.querySelectorAll('td')]
        .slice(0, 3)
        .map((cell) => cell.textContent)
    );
  unmount();
  return rows;
};

it('lists a place emptied since on a day it held money, and not today', async () => {
  vi.setSystemTime(new Date(2026, 11, 30));
  await withLedgerJournal(JOURNAL, async (_run, journal) => {
    layout.mainPath = journal;
    const today = [['Assets:Bank', 'USD', '140 USD']];
    expect(await rowsOn('2026-11-30')).toEqual([
      ['Assets:Bank', 'USD', '100 USD'],
      ['Assets:Old Wallet', 'USD', '40 USD'],
    ]);
    expect(await rowsOn('2026-12-30')).toEqual(today);
    expect(await rowsOn()).toEqual(today);
    expect(await rowsOn('nonsense')).toEqual(today);
  });
});
