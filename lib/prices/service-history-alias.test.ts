import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CommodityPriceRepository } from './repository';
import type { PriceService } from './service';
import { makePriceService, seedUser } from './testHelpers';
import { getJournalDir } from '@/lib/journal/layout';
import { push, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';

// The real gate reads the crypto row through the app-wide database, which the
// test database does not share. These users have no encryption.
vi.mock('@/lib/crypto/gate', () => ({ cryptoStatus: async () => 'unset' }));

const USER = 'u-history';

// The journal names the Australian dollar by its alias `AUD` and Toman as
// `Kirt`; ledger lists them as `AU$` and `KIRT`.
const JOURNAL = `2026-01-01 Opening balances
    Assets:Bank           1000 USD
    Assets:Bank            500 EUR
    Assets:Wallet            2 BTC
    Assets:Bank          10000 Kirt
    Assets:Bank            300 AUD
    Equity:Opening
`;

// The owner's price-db.ledger, which ledger reads before the journal, so it
// carries the declarations its own `P` lines rely on.
const ownerPriceDb = (prices: string[]) =>
  [
    'commodity USD',
    'commodity AU$',
    '    alias AUD',
    'commodity KIRT',
    '    alias Kirt',
    '',
    'P 2026-07-01 Kirt 0.01 USD',
    'P 2026-07-01 BTC 40000 USD',
    ...prices,
    '',
  ].join('\n');

describe('price history of a commodity held under an aliased name', () => {
  let ctx: TestDbContext;
  let service: PriceService;

  const seed = async (prices: string[], journal = JOURNAL) => {
    await seedUser(ctx, USER, journal, 'USD');
    await fs.writeFile(
      path.join(getJournalDir(USER), 'price-db.ledger'),
      ownerPriceDb(prices),
      'utf-8'
    );
    await push(USER);
  };

  const knownRow = async (symbol: string) =>
    (await service.listKnownPrices(USER)).find((row) => row.symbol === symbol);

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('prices-history-alias-');
    service = makePriceService(ctx);
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('reads AU$ priced against its alias AUD, and only AU$', async () => {
    await seed(['P 2026-07-01 AUD 0.5 USD']);

    // ledger reads a bare `AU$` as a regex the `$` anchors, matching nothing.
    expect(await service.listPriceHistory(USER, 'AU$')).toEqual([
      { date: '2026-07-01', price: 0.5, quote: 'USD' },
    ]);
    expect(await service.listPriceHistory(USER, 'KIRT')).toEqual([
      { date: '2026-07-01', price: 0.01, quote: 'USD' },
    ]);
    expect(await knownRow('AU$')).toMatchObject({ price: 0.5, quote: 'USD' });
  });

  it('matches a quoted name and `$` exactly, quotes kept', async () => {
    // `ledger prices` only reports commodities the journal posts.
    await seed(
      ['P 2026-07-01 "1INCH" 3 USD', 'P 2026-07-01 $ 0.9 USD'],
      `${JOURNAL}
2026-01-02 More holdings
    Assets:Wallet          1 "1INCH"
    Assets:Bank            1 $
    Equity:Opening
`
    );

    // `ledger commodities` prints `"1INCH"` with its quotes; the limit only
    // matches if it keeps them.
    expect(await service.listPriceHistory(USER, '"1INCH"')).toEqual([
      { date: '2026-07-01', price: 3, quote: 'USD' },
    ]);
    // A bare `$` regex would match every price in the journal.
    expect(await service.listPriceHistory(USER, '$')).toEqual([
      { date: '2026-07-01', price: 0.9, quote: 'USD' },
    ]);
  });

  it('values AU$ through the stored USDT → AUD pivot leg', async () => {
    await seed([]);
    const fetchedAt = new Date('2026-12-10T03:00:00Z');
    await new CommodityPriceRepository(ctx.db).insert(
      [
        { symbol: 'USDT', quote: 'USD', price: 1 },
        { symbol: 'USDT', quote: 'AUD', price: 1.6 },
      ].map((row) => ({ ...row, fetchedAt, fetchedDate: '2026-12-10' }))
    );
    await service.regenerateUserPriceDb(USER);

    // 1 AU$ = 1 / 1.6 USDT = 0.625 USD, bridged by ledger.
    expect(await service.listPriceHistory(USER, 'AU$')).toEqual([
      { date: '2026-12-10', price: 0.625, quote: 'USD' },
    ]);
    expect(await knownRow('AU$')).toMatchObject({
      price: 0.625,
      quote: 'USD',
      source: 'fetched',
    });
  });

  it('labels a manual price set under the alias as manual', async () => {
    await seed([]);
    const result = await service.addManualPrices(USER, {
      date: '2026-08-01',
      time: '12:00',
      utcOffsetMinutes: 0,
      quote: 'USD',
      rows: [
        { symbol: 'AUD', price: 0.7 },
        { symbol: 'KIRT', price: 0.02 },
      ],
    });
    expect(result).toEqual({ ok: true });

    expect(await knownRow('AU$')).toMatchObject({
      price: 0.7,
      source: 'manual',
    });
    expect(await knownRow('KIRT')).toMatchObject({
      price: 0.02,
      source: 'manual',
    });
  });

  it('labels a manual price saved under a word-named commodity alias as manual', async () => {
    // `Toman` is its own pricing symbol, so a row saved under its alias `IRT`
    // only matches once both sides are keyed by pricingSymbol.
    await seed(
      ['commodity Toman', '    alias IRT'],
      `${JOURNAL}
2026-01-02 More holdings
    Assets:Bank         5000 Toman
    Equity:Opening
`
    );
    const result = await service.addManualPrices(USER, {
      date: '2026-08-01',
      time: '12:00',
      utcOffsetMinutes: 0,
      quote: 'USD',
      rows: [{ symbol: 'IRT', price: 0.00002 }],
    });
    expect(result).toEqual({ ok: true });

    expect(await knownRow('Toman')).toMatchObject({
      price: 0.00002,
      source: 'manual',
    });
  });
});
