import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FEE_ACCOUNT } from '../monthlyCheck';

let mainPath = '';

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
    getFingerprint: async () => '',
    ensureLayoutCached: async () => ({ mainPath }),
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
});
