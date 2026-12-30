import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CommodityPriceRepository } from './repository';
import { makePriceService, seedUser } from './testHelpers';
import { getJournalDir } from '@/lib/journal/layout';
import { resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

// The real gate reads the crypto row through the app-wide database, which the
// test database does not share. These users have no encryption.
vi.mock('@/lib/crypto/gate', () => ({ cryptoStatus: async () => 'unset' }));

describe('a fiat the journal names by a symbol the provider cannot read', () => {
  let ctx: TestDbContext;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('prices-aliased-fiat-');
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('prices AU$ through its alias AUD, so ledger converts it', async () => {
    await seedUser(ctx, 'owen', SEVERAL_COMMODITIES_JOURNAL, 'USD');
    const service = makePriceService(ctx);

    // What the provider is asked for: AU$ goes by AUD.
    expect(await service.listNormalizedSymbolsForUser('owen')).toContain('AUD');

    const fetchedAt = new Date('2026-12-10T03:00:00Z');
    await new CommodityPriceRepository(ctx.db).insert(
      [
        { symbol: 'USDT', quote: 'USD', price: 1 },
        { symbol: 'USDT', quote: 'AUD', price: 1.5 },
      ].map((row) => ({ ...row, fetchedAt, fetchedDate: '2026-12-10' }))
    );
    await service.regenerateUserPriceDb('owen');

    const generated = await fs.readFile(
      path.join(getJournalDir('owen'), 'generated-prices.ledger'),
      'utf-8'
    );
    // The leg is kept, under the journal's own commodity, never the alias.
    expect(generated).toMatch(/^P .* USDT 1\.5\d* AU\$$/m);
    expect(generated).not.toMatch(/\bAUD\b/);

    // The 300 AUD opening balance, through USDT: 300 / 1.5 × 1 = 200 USD.
    const converted = await withLedgerJournal(
      `${generated}\n${SEVERAL_COMMODITIES_JOURNAL}`,
      (run) =>
        run([
          'balance',
          'Assets:Bank',
          '--limit',
          'commodity == "AU$"',
          '-X',
          'USD',
          '--format',
          '%(display_total)\n',
        ])
    );
    expect(converted.trim()).toBe('200.00 USD');
  });
});
