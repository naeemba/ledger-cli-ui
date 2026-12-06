import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetPriceLockForTests } from './lock';
import type { PriceService } from './service';
import { makePriceService, seedUser } from './testHelpers';
import { getJournalDir } from '@/lib/journal/layout';
import { resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

vi.mock('@/lib/crypto/gate', () => ({ cryptoStatus: async () => 'unset' }));

const JOURNAL = '2026/06/01 Opening\n  Assets:Cash  1000000 KIRT\n  Equity\n';

describe('PriceService flipped manual prices', () => {
  let ctx: TestDbContext;
  let service: PriceService;

  beforeEach(async () => {
    resetObjectStore();
    __resetPriceLockForTests();
    ctx = await setupTestDb('prices-manual-inverted-');
    service = makePriceService(ctx);
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    vi.restoreAllMocks();
  });

  it('saves "1 USDT = 301644 KIRT" as typed, and ledger converts KIRT back to USDT', async () => {
    await seedUser(ctx, 'alice', JOURNAL, 'USD');
    const result = await service.addManualPrices('alice', {
      date: '2026-06-27',
      utcOffsetMinutes: 0,
      quote: 'USDT',
      inverted: true,
      rows: [{ symbol: 'KIRT', price: 301644 }],
    });
    expect(result).toEqual({ ok: true });

    const [saved] = await service.listManualPrices('alice');
    expect(saved).toMatchObject({
      symbol: 'USDT',
      quote: 'KIRT',
      price: 301644,
    });

    const priceDb = await fs.readFile(
      path.join(getJournalDir('alice'), 'generated-prices.ledger'),
      'utf-8'
    );
    // Padded, so ledger's inverse is not cut to the typed 0 decimals.
    expect(priceDb).toContain('USDT 301644.000000000000 KIRT');

    const balance = await withLedgerJournal(
      JOURNAL,
      (run, journal) =>
        run([
          '--price-db',
          path.join(path.dirname(journal), 'prices.ledger'),
          'balance',
          'Assets',
          '-X',
          'USDT',
          '--flat',
          '--no-total',
          '--format',
          '%(quantity(scrub(display_total)))|%(commodity(scrub(display_total)))\\n',
        ]),
      { 'prices.ledger': priceDb }
    );
    // 1,000,000 / 301,644 = 3.3151…, not 3 (or 0 for a single KIRT).
    const [quantity, commodity] = balance.trim().split('|');
    expect(commodity).toBe('USDT');
    expect(Number(quantity)).toBeCloseTo(3.31516, 4);
  });

  it('keeps one row per commodity when several are flipped against the same quote', async () => {
    await seedUser(ctx, 'alice', JOURNAL, 'USD');
    await service.addManualPrices('alice', {
      date: '2026-06-27',
      utcOffsetMinutes: 0,
      quote: 'USDT',
      inverted: true,
      rows: [
        { symbol: 'KIRT', price: 301.644 },
        { symbol: 'EUR', price: 0.92 },
      ],
    });
    const saved = await service.listManualPrices('alice');
    expect(saved.map((row) => `${row.symbol}|${row.quote}`).sort()).toEqual([
      'USDT|EUR',
      'USDT|KIRT',
    ]);
  });
});
