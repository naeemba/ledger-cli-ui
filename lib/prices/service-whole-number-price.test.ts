import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommodityPriceRepository } from './repository';
import type { PriceService } from './service';
import { makePriceService, seedUser } from './testHelpers';
import { resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';

// The real gate reads the crypto row through the app-wide database, which the
// test database does not share. These users have no encryption.
vi.mock('@/lib/crypto/gate', () => ({ cryptoStatus: async () => 'unset' }));

// Prices the owner wrote by hand, with no decimals for ledger to carry into
// the inverse.
const JOURNAL = `P 2026-07-01 USD 100000 KIRT
P 2026-07-01 BTC 12000000000 KIRT

2026-07-02 * hold
  Assets:A   40000 KIRT
  Equity    -40000 KIRT
`;

describe('a commodity priced only by the inverse of a whole-number price', () => {
  let ctx: TestDbContext;
  let service: PriceService;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('prices-whole-number-');
    service = makePriceService(ctx);
    await seedUser(ctx, 'owen', JOURNAL, 'USD');
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it.each([
    ['USD', 1 / 100000],
    ['BTC', 1 / 12000000000],
  ])('values 1 KIRT in %s', async (base, price) => {
    const rows = await service.listKnownPricesInBase('owen', base);
    const kirt = rows.find((row) => row.symbol === 'KIRT');
    expect(kirt?.quote).toBe(base);
    // A ratio, since any small number is close to 0.
    expect((kirt?.price ?? 0) / price).toBeCloseTo(1, 6);
  });

  it('dates its history from the pivot at the price ledger converts with', async () => {
    // The owner's USD price beats the padded USDT legs.
    const fetchedAt = new Date('2026-07-01T00:00:00Z');
    await new CommodityPriceRepository(ctx.db).insert(
      [
        { symbol: 'USDT', quote: 'USD', price: 1 },
        { symbol: 'USDT', quote: 'KIRT', price: 100000 },
      ].map((row) => ({ ...row, fetchedAt, fetchedDate: '2026-07-01' }))
    );
    await service.regenerateUserPriceDb('owen');

    expect(await service.listPriceHistory('owen', 'KIRT')).toEqual([
      { date: '2026-07-01', price: 0.00001, quote: 'USD' },
    ]);
  });
});
