import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FEE_ACCOUNT } from '../monthlyCheck';

let mainPath = '';
let userPriceDbPath: string | undefined;

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'alice' }),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: () => ({ allowed: true }),
  READ: 'read',
  RATE_LIMIT_MESSAGE: 'Too many requests.',
}));

vi.mock('@/lib/journal', () => ({
  journalRepository: {
    ensureLayoutCached: async () => ({ mainPath, userPriceDbPath }),
    readFile: (file: string) => fs.readFile(file, 'utf8'),
  },
}));

describe('previewMonthlyCheckAction', () => {
  let directory: string;

  beforeAll(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'monthly-check-'));
    mainPath = path.join(directory, 'main.ledger');
    await fs.writeFile(
      mainPath,
      '2026/01/01 Opening\n    Assets:Bank  USD 100\n    Equity:Opening\n'
    );
  });

  afterAll(async () => {
    await fs.rm(directory, { recursive: true, force: true });
  });

  it('shows ledger rejecting the check without leaking server paths', async () => {
    const { previewMonthlyCheckAction } = await import('./previewMonthlyCheck');
    const result = await previewMonthlyCheckAction({
      date: '2026-12-31',
      feeAccount: DEFAULT_FEE_ACCOUNT,
      places: [{ account: 'Assets:Exchange', commodity: '1INCH', amount: '5' }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/^Ledger rejected the check: /);
    expect(result.message).toContain("Unexpected char '5'");
    expect(result.message).not.toContain('/tmp/');
    expect(result.message).not.toContain(directory);
  });

  it('refuses a price-db that includes a file outside the journal folder', async () => {
    userPriceDbPath = path.join(directory, 'price-db.ledger');
    await fs.writeFile(userPriceDbPath, 'include /etc/passwd\n');
    try {
      const { previewMonthlyCheckAction } =
        await import('./previewMonthlyCheck');
      const result = await previewMonthlyCheckAction({
        date: '2026-12-31',
        feeAccount: DEFAULT_FEE_ACCOUNT,
        places: [
          { account: 'Assets:Exchange', commodity: 'USD', amount: '100' },
        ],
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.message).toMatch(/^price-db\.ledger, line 1: /);
      expect(result.message).toContain(
        'includes a file outside your journal folder'
      );
      expect(result.message).not.toContain('Ledger rejected the check');
    } finally {
      userPriceDbPath = undefined;
    }
  });
});
