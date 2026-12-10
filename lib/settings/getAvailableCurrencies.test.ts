import { describe, it, expect, vi } from 'vitest';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const runLedger = vi.hoisted(() => vi.fn());
vi.mock('@/utils/runLedger', () => ({ default: runLedger }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'AU$' }) }),
}));
vi.mock('@/lib/auth/require-user', () => ({
  getOptionalUser: async () => ({ id: 'alice' }),
}));
vi.mock('./instances', () => ({
  userSettingRepository: { get: async () => null },
}));
vi.mock('@/lib/env', () => ({ env: { DEFAULT_CURRENCY: 'USD' } }));

// Declares AU$ (alias AUD) and KIRT (alias Kirt), and posts nothing in USD.
const JOURNAL = `commodity AU$
    alias AUD
commodity KIRT
    alias Kirt

2026-01-01 Opening
    Assets:Bank    100 AU$
    Equity:Opening

2026-01-02 Kirt
    Assets:Kirt    5 Kirt
    Equity:Opening
`;

describe('getAvailableCurrencies', () => {
  it('offers the default currency back while a session override is on', async () => {
    await withLedgerJournal(JOURNAL, async (run) => {
      runLedger.mockImplementation(run);
      const { getAvailableCurrencies } =
        await import('./getAvailableCurrencies');
      const { currencies, base } = await getAvailableCurrencies();
      expect(base).toBe('AU$');
      expect(currencies[0]).toBe('AU$');
      expect(currencies).toContain('USD');
      expect(currencies).toContain('KIRT');
    });
  });
});
