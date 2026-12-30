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

// No price directive: ledger works the price out from what each lot cost.
const COST_JOURNAL = `2026-07-01 * buy
  Assets:A   1190000 KIRT @@ 10 USD
  Equity

2026-07-02 * buy
  Assets:A   300000000 KIRT @@ 100 USD
  Equity
`;

const DECIMAL_COMMA_JOURNAL = `--decimal-comma

P 2026-07-01 GOLD 1234 USD

2026-07-02 * buy
  Assets:A   2 GOLD
  Equity

2026-07-02 * buy
  Assets:A   2 SILVER @@ 10,50 USD
  Equity

2026-07-02 * hold
  Assets:A   10 EUR
  Equity
`;

describe('a commodity whose price ledger works out from whole numbers', () => {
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

  describe('from the cost of each purchase', () => {
    beforeEach(() => seedUser(ctx, 'anna', COST_JOURNAL, 'USD'));

    // Prices are checked times the quantity bought, since any small number is
    // close to 0.
    it('keeps every digit in the price history', async () => {
      const [first, second, ...rest] = await service.listPriceHistory(
        'anna',
        'KIRT'
      );
      expect(rest).toEqual([]);
      expect(first).toMatchObject({ date: '2026-07-01', quote: 'USD' });
      expect(first.price * 1190000).toBeCloseTo(10, 6);
      expect(second).toMatchObject({ date: '2026-07-02', quote: 'USD' });
      expect(second.price * 300000000).toBeCloseTo(100, 6);
    });

    it('keeps every digit in the known price', async () => {
      const rows = await service.listKnownPrices('anna');
      const kirt = rows.find((row) => row.symbol === 'KIRT');
      expect(kirt?.quote).toBe('USD');
      expect((kirt?.price ?? 0) * 300000000).toBeCloseTo(100, 6);
    });
  });

  // Under this option ledger reads a `.` as a thousands mark, and prints a bare
  // quantity with a comma.
  describe('in a journal with decimal commas', () => {
    beforeEach(() => seedUser(ctx, 'dora', DECIMAL_COMMA_JOURNAL, 'USD'));

    const goldAndSilver = [
      expect.objectContaining({ symbol: 'GOLD', price: 1234, quote: 'USD' }),
      expect.objectContaining({ symbol: 'SILVER', price: 5.25, quote: 'USD' }),
    ];

    it('reads the known prices', async () => {
      expect(await service.listKnownPrices('dora')).toEqual(
        expect.arrayContaining(goldAndSilver)
      );
    });

    it('reads the known prices in the base currency', async () => {
      expect(await service.listKnownPricesInBase('dora', 'USD')).toEqual(
        expect.arrayContaining(goldAndSilver)
      );
    });

    it('reads the price history', async () => {
      expect(await service.listPriceHistory('dora', 'SILVER')).toEqual([
        { date: '2026-07-02', price: 5.25, quote: 'USD' },
      ]);
    });

    it('reads the price history of a currency priced through the pivot', async () => {
      const fetchedAt = new Date('2026-07-01T00:00:00Z');
      await new CommodityPriceRepository(ctx.db).insert(
        [
          { symbol: 'USDT', quote: 'USD', price: 1 },
          { symbol: 'USDT', quote: 'EUR', price: 0.8 },
        ].map((row) => ({ ...row, fetchedAt, fetchedDate: '2026-07-01' }))
      );
      await service.regenerateUserPriceDb('dora');

      expect(await service.listPriceHistory('dora', 'EUR')).toEqual([
        { date: '2026-07-01', price: 1.25, quote: 'USD' },
      ]);
    });
  });
});
