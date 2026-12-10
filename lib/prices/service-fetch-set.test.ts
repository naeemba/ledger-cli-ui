import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { resetCoinCache } from './coingecko/coinCache';
import { __resetPriceLockForTests } from './lock';
import { ManualPriceRepository } from './manualRepository';
import { CommodityMappingRepository } from './mappingRepository';
import {
  CommodityPriceRepository,
  PriceFetchRunRepository,
} from './repository';
import { PriceService } from './service';
import { CommodityDefinitionService } from '@/lib/commodities/service';
import { getJournalDir } from '@/lib/journal/layout';
import { JournalRepository } from '@/lib/journal/repository';
import { parseUnconverted } from '@/lib/settings/parseUnconverted';
import { UserSettingRepository } from '@/lib/settings/repository';
import { push, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { runLedgerForUser } from '@/utils/runLedgerForUser';

// The real gate reads the crypto row through the app-wide database, which the
// test database does not share. These users have no encryption.
vi.mock('@/lib/crypto/gate', () => ({ cryptoStatus: async () => 'unset' }));

type Coin = { id: string; symbol: string };

/**
 * Stand-in for CoinGecko: `/coins/markets` answers with `coins` (the list
 * auto-classification reads), `/simple/price` with `prices`. Returns the spy so
 * a test can read which ids and currencies were asked for.
 */
const mockProvider = (
  prices: Record<string, Record<string, number>>,
  coins: Coin[] = []
) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    const body = url.includes('/coins/markets')
      ? coins.map((coin) => ({ ...coin, market_cap_rank: 1 }))
      : prices;
    return { ok: true, status: 200, json: async () => body } as Response;
  });

const priceRequests = (spy: ReturnType<typeof mockProvider>): string =>
  spy.mock.calls
    .map(([input]) => decodeURIComponent(String(input)))
    .filter((url) => url.includes('/simple/price'))
    .join('\n');

describe('PriceService fetch set', () => {
  let ctx: TestDbContext;
  let service: PriceService;
  let journalRepo: JournalRepository;

  const seedUser = async (
    id: string,
    journal: string,
    baseCurrency: string
  ) => {
    await ctx.insertUser(id, id, `${id}@example.com`);
    await new UserSettingRepository(ctx.db).upsertBaseCurrency(
      id,
      baseCurrency
    );
    const dir = getJournalDir(id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'main.ledger'), journal, 'utf-8');
    await push(id);
  };

  const seedMapping = (
    userId: string,
    entries: Array<{ symbol: string; kind: string; providerId: string }>
  ) =>
    new CommodityMappingRepository(ctx.db).upsertMany(
      entries.map((entry) => ({ userId, ...entry, source: 'auto' as const }))
    );

  const priceFile = (userId: string) =>
    fs.readFile(
      path.join(getJournalDir(userId), 'generated-prices.ledger'),
      'utf-8'
    );

  /** What the missing-rates banner lists for `currency` (same ledger call). */
  const unconvertedIn = async (userId: string, currency: string) =>
    parseUnconverted(
      await runLedgerForUser(
        userId,
        ['balance', '--flat', '--no-total', '-X', currency],
        journalRepo
      ),
      currency
    );

  beforeEach(async () => {
    resetObjectStore();
    resetCoinCache();
    __resetPriceLockForTests();
    ctx = await setupTestDb('prices-fetch-set-');
    journalRepo = new JournalRepository(ctx.db);
    service = new PriceService({
      db: ctx.db,
      commodityRepo: new CommodityPriceRepository(ctx.db),
      runRepo: new PriceFetchRunRepository(ctx.db),
      journalRepo,
      manualRepo: new ManualPriceRepository(ctx.db),
      mappingRepo: new CommodityMappingRepository(ctx.db),
      settingRepo: new UserSettingRepository(ctx.db),
    });
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
    vi.restoreAllMocks();
  });

  it('converts BTC and USDT into a display currency the journal does not hold', async () => {
    // The journal holds no AUD. Without a `USDT → AUD` leg ledger has no path
    // out of USD, and `-X AUD` leaves every amount unconverted.
    await seedUser(
      'ava',
      '2026/12/01 Open\n  Assets:Wallet  1 BTC\n  Assets:Wallet  100 USDT\n  Equity\n',
      'AUD'
    );
    await seedMapping('ava', [
      { symbol: 'BTC', kind: 'crypto', providerId: 'bitcoin' },
      { symbol: 'USDT', kind: 'crypto', providerId: 'tether' },
    ]);
    const spy = mockProvider({
      bitcoin: { usd: 90000 },
      tether: { usd: 1, aud: 1.5 },
    });

    await service.refreshAll();

    expect(priceRequests(spy)).toContain('aud');
    expect(await priceFile('ava')).toMatch(/USDT 1\.5\d* AUD/);
    expect(await unconvertedIn('ava', 'AUD')).toEqual([]);
  });

  it('fetches a held symbol whose journal is only in storage, not on local disk', async () => {
    // A redeploy leaves an empty disk; reading it without a pull finds a stub
    // journal, plans nothing for the user, and their prices stop updating.
    await seedUser(
      'dana',
      '2026/12/01 Open\n  Assets:Wallet  10 DAI\n  Equity\n',
      'USD'
    );
    // No mapping row: the pulled journal is the only place DAI can come from.
    await fs.rm(getJournalDir('dana'), { recursive: true, force: true });
    const spy = mockProvider({ dai: { usd: 1 } }, [
      { id: 'dai', symbol: 'dai' },
    ]);

    await service.refreshAll();

    expect(priceRequests(spy)).toContain('dai');
  });

  it('fetches a mapped symbol even when the journal it came from cannot be read', async () => {
    // A locked encrypted journal cannot be pulled; the mapping row is the
    // record that the user prices TRX.
    await seedUser('tom', '; nothing readable here\n', 'USD');
    await seedMapping('tom', [
      { symbol: 'TRX', kind: 'crypto', providerId: 'tron' },
    ]);
    const spy = mockProvider({ tron: { usd: 0.25 } });

    await service.refreshAll();

    expect(priceRequests(spy)).toContain('tron');
  });

  it('maps and prices a newly imported commodity without waiting for the daily run', async () => {
    await seedUser(
      'pat',
      '2026/12/01 Open\n  Assets:Wallet  50 POL\n  Equity\n',
      'USD'
    );
    mockProvider({ 'polygon-ecosystem-token': { usd: 0.2 } }, [
      { id: 'polygon-ecosystem-token', symbol: 'pol' },
    ]);

    await service.refreshUser('pat');

    const mapping = await new CommodityMappingRepository(ctx.db).mapForUser(
      'pat'
    );
    expect(mapping.get('POL')).toMatchObject({
      kind: 'crypto',
      providerId: 'polygon-ecosystem-token',
    });
    expect(await unconvertedIn('pat', 'USD')).toEqual([]);
  });

  it('still rebuilds the price file from stored prices when the fetch fails', async () => {
    // The import and both currency actions rely on this never throwing: the
    // caller's own change already worked.
    await seedUser(
      'kim',
      '2026/12/01 Open\n  Assets:Wallet  1 BTC\n  Equity\n',
      'USD'
    );
    await seedMapping('kim', [
      { symbol: 'BTC', kind: 'crypto', providerId: 'bitcoin' },
    ]);
    const fetchedAt = new Date('2026-12-01T06:00:00Z');
    await new CommodityPriceRepository(ctx.db).insert([
      {
        symbol: 'BTC',
        quote: 'USD',
        price: 90000,
        fetchedAt,
        fetchedDate: '2026-12-01',
      },
    ]);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    await expect(service.refreshUser('kim')).resolves.toBeUndefined();

    expect(await priceFile('kim')).toMatch(/BTC 90000(\.0+)? USD/);
  });

  it('skips the provider when switching to a currency already priced', async () => {
    await seedUser(
      'lee',
      '2026/12/01 Open\n  Assets:Wallet  1 BTC\n  Equity\n',
      'USD'
    );
    await seedMapping('lee', [
      { symbol: 'EUR', kind: 'fiat', providerId: 'eur' },
    ]);
    await new CommodityPriceRepository(ctx.db).insert([
      {
        symbol: 'USDT',
        quote: 'EUR',
        price: 0.9,
        fetchedAt: new Date('2026-12-01T06:00:00Z'),
        fetchedDate: '2026-12-01',
      },
    ]);
    const spy = mockProvider({ tether: { usd: 1, eur: 0.9 } });

    await service.priceDisplayCurrency('lee', 'EUR');
    await service.priceDisplayCurrency('lee', 'USD');
    expect(priceRequests(spy)).toBe('');

    await service.priceDisplayCurrency('lee', 'AUD');
    expect(priceRequests(spy)).toContain('aud');
  });

  it('prices a display currency picked by a name only its alias makes readable', async () => {
    // AU$ is no symbol the provider reads; the journal's `alias AUD` is.
    await seedUser(
      'rex',
      'commodity AU$\n    alias AUD\n\n2026/12/01 Open\n  Assets:Wallet  1 BTC\n  Equity\n',
      'USD'
    );
    await seedMapping('rex', [
      { symbol: 'BTC', kind: 'crypto', providerId: 'bitcoin' },
    ]);
    const spy = mockProvider({
      bitcoin: { usd: 90000 },
      tether: { usd: 1, aud: 1.5 },
    });

    await service.priceDisplayCurrency('rex', 'AU$');
    expect(priceRequests(spy)).toContain('aud');
    expect(await unconvertedIn('rex', 'AU$')).toEqual([]);
  });

  it('asks the provider again for a mapped currency whose first fetch failed', async () => {
    // A failed first pick leaves the mapping row with no stored leg; a later
    // switch must retry rather than trust the row.
    await seedUser(
      'ida',
      '2026/12/01 Open\n  Assets:Wallet  1 BTC\n  Equity\n',
      'USD'
    );
    await seedMapping('ida', [
      { symbol: 'AUD', kind: 'fiat', providerId: 'aud' },
    ]);
    const spy = mockProvider({ tether: { usd: 1, aud: 1.5 } });

    await service.priceDisplayCurrency('ida', 'AUD');
    expect(priceRequests(spy)).toContain('aud');
  });

  it('prices a currency for a user even when another user already stored its leg', async () => {
    // Stored prices are shared, but a leg only reaches a user's file through
    // that user's own mapping row; another user's leg must not skip the fetch.
    await seedUser(
      'bob',
      '2026/12/01 Open\n  Assets:Wallet  1 BTC\n  Equity\n',
      'USD'
    );
    await seedMapping('bob', [
      { symbol: 'BTC', kind: 'crypto', providerId: 'bitcoin' },
    ]);
    await new CommodityPriceRepository(ctx.db).insert([
      {
        symbol: 'USDT',
        quote: 'AUD',
        price: 1.5,
        fetchedAt: new Date('2026-12-01T06:00:00Z'),
        fetchedDate: '2026-12-01',
      },
    ]);
    const spy = mockProvider({
      bitcoin: { usd: 90000 },
      tether: { usd: 1, aud: 1.5 },
    });

    await service.priceDisplayCurrency('bob', 'AUD');
    expect(priceRequests(spy)).toContain('aud');
    expect(await unconvertedIn('bob', 'AUD')).toEqual([]);
  });

  it('rebuilds on a skipped switch so a leg stored after a failed fetch lands', async () => {
    // ann's first AUD fetch fails; another user then stores USDT → AUD. Her
    // next switch skips the provider but must still rebuild her file.
    await seedUser(
      'ann',
      '2026/12/01 Open\n  Assets:Wallet  1 BTC\n  Equity\n',
      'USD'
    );
    await seedMapping('ann', [
      { symbol: 'BTC', kind: 'crypto', providerId: 'bitcoin' },
      { symbol: 'AUD', kind: 'fiat', providerId: 'aud' },
    ]);
    const prices = new CommodityPriceRepository(ctx.db);
    await prices.insert([
      {
        symbol: 'BTC',
        quote: 'USD',
        price: 90000,
        fetchedAt: new Date('2026-12-01T06:00:00Z'),
        fetchedDate: '2026-12-01',
      },
    ]);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('rate limited'));
    await service.refreshUser('ann', 'AUD');
    expect(await unconvertedIn('ann', 'AUD')).toEqual(['BTC']);
    vi.restoreAllMocks();

    await prices.insert([
      {
        symbol: 'USDT',
        quote: 'USD',
        price: 1,
        fetchedAt: new Date('2026-12-01T07:00:00Z'),
        fetchedDate: '2026-12-01',
      },
      {
        symbol: 'USDT',
        quote: 'AUD',
        price: 1.5,
        fetchedAt: new Date('2026-12-01T07:00:00Z'),
        fetchedDate: '2026-12-01',
      },
    ]);
    const spy = mockProvider({});

    await service.priceDisplayCurrency('ann', 'AUD');
    expect(priceRequests(spy)).toBe('');
    expect(await unconvertedIn('ann', 'AUD')).toEqual([]);
  });

  it('keeps a session-only display currency priced after a later rebuild', async () => {
    // The session currency lives in a cookie the daily job never sees; its
    // mapping row is what keeps its leg in the file after the next rebuild.
    await seedUser(
      'sam',
      '2026/12/01 Open\n  Assets:Wallet  1 BTC\n  Equity\n',
      'USD'
    );
    await seedMapping('sam', [
      { symbol: 'BTC', kind: 'crypto', providerId: 'bitcoin' },
    ]);
    const spy = mockProvider({
      bitcoin: { usd: 90000 },
      tether: { usd: 1, eur: 0.9 },
    });

    await service.refreshUser('sam', 'EUR');
    expect(priceRequests(spy)).toContain('eur');

    await service.regenerateUserPriceDb('sam');
    expect(await priceFile('sam')).toMatch(/USDT 0\.9\d* EUR/);
    expect(await unconvertedIn('sam', 'EUR')).toEqual([]);
  });

  describe('saving a commodity alias', () => {
    // A journal holding AU$ and Kirt, a manual rate quoted in KIRT, and a
    // price file already built from it. AU$ and Kirt mean nothing to the
    // provider or to the KIRT rate until `alias AUD` and `alias KIRT` are
    // declared on the commodities page.
    const seedRoo = async () => {
      await seedUser(
        'roo',
        '2026/12/01 Open\n  Assets:Bank  100 AU$\n  Assets:Cash  1000000 Kirt\n  Equity\n',
        'USD'
      );
      await new ManualPriceRepository(ctx.db).upsertMany([
        {
          userId: 'roo',
          symbol: 'USDT',
          quote: 'KIRT',
          price: 1000000,
          pricedAt: new Date('2026-12-01T06:00:00Z'),
        },
      ]);
      await service.regenerateUserPriceDb('roo');
      expect(await unconvertedIn('roo', 'USD')).toHaveLength(2);
    };

    const declare = (
      definitions: CommodityDefinitionService,
      symbol: string,
      alias: string
    ) =>
      definitions.create('roo', {
        symbol,
        note: '',
        aliases: [alias],
        decimalPlaces: null,
        nomarket: false,
        isDefault: false,
      });

    const rebuildingDefinitions = () =>
      new CommodityDefinitionService(journalRepo, (userId) =>
        service.writeUserPriceDb(userId)
      );

    it('prices the aliased commodities without waiting for the daily run', async () => {
      mockProvider({ tether: { usd: 1, aud: 1.5 } });
      await seedRoo();
      const definitions = rebuildingDefinitions();

      expect(await declare(definitions, 'AU$', 'AUD')).toEqual({ ok: true });
      expect(await declare(definitions, 'Kirt', 'KIRT')).toEqual({ ok: true });
      await service.refreshUser('roo');

      expect(await unconvertedIn('roo', 'USD')).toEqual([]);
    });

    it('keeps the journal readable when the fetch after the save fails', async () => {
      // The old price file names KIRT; once `alias KIRT` is declared that line
      // would abort every read unless the save rebuilt the file itself.
      await seedRoo();
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('timeout'));
      const definitions = rebuildingDefinitions();

      expect(await declare(definitions, 'Kirt', 'KIRT')).toEqual({ ok: true });
      expect(await declare(definitions, 'AU$', 'AUD')).toEqual({ ok: true });
      await service.refreshUser('roo');

      // ledger still reads the journal: the save renamed the KIRT rate to
      // Kirt. Nothing converts yet, since no USDT → USD price was fetched.
      expect(await priceFile('roo')).not.toMatch(/KIRT/);
      expect(await priceFile('roo')).toMatch(/Kirt/);
      expect(await unconvertedIn('roo', 'USD')).toHaveLength(2);
    });

    it('refuses the save and leaves the journal readable when the rebuild fails', async () => {
      await seedRoo();
      const definitions = new CommodityDefinitionService(journalRepo, () =>
        Promise.reject(new Error('database unavailable'))
      );

      const result = await declare(definitions, 'Kirt', 'KIRT');

      expect(result.ok).toBe(false);
      await expect(
        fs.access(path.join(getJournalDir('roo'), 'definitions.ledger'))
      ).rejects.toThrow();
      expect(await unconvertedIn('roo', 'USD')).toHaveLength(2);
    });
  });
});
