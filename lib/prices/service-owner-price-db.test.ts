import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ManualPriceRepository } from './manualRepository';
import { CommodityMappingRepository } from './mappingRepository';
import {
  CommodityPriceRepository,
  PriceFetchRunRepository,
} from './repository';
import { PriceService } from './service';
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

vi.mock('@/lib/crypto/gate', () => ({ cryptoStatus: async () => 'unset' }));

// The owner's uploaded price-db.ledger: the journal writes Toman as `Kirt`,
// the declarations make it an alias of `KIRT`, and `$` is declared with
// `USD` as its alias. Neither file includes the other.
const DECLARATIONS = [
  'commodity $',
  '\talias USD',
  '\tformat $1,000.00',
  '',
  'commodity KIRT',
  '\talias Kirt',
  '\tformat KIRT 1,000.000',
  '',
].join('\n');

const JOURNAL = [
  '2026/11/30 Open',
  '\tAssets:Bank  23597.564 Kirt',
  '\tAssets:Crypto  100 USDT',
  '\tAssets:Btc  1 BTC',
  '\tEquity',
  '',
].join('\n');

const USER = 'owner';

describe("PriceService with the owner's price-db.ledger", () => {
  let ctx: TestDbContext;
  let service: PriceService;
  let journalRepo: JournalRepository;
  let dir: string;

  const ledger = (args: string[]) => runLedgerForUser(USER, args, journalRepo);
  const fetched = (
    symbol: string,
    quote: string,
    price: number,
    at: string
  ) => ({
    symbol,
    quote,
    price,
    fetchedAt: new Date(at),
    fetchedDate: at.slice(0, 10),
  });

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('prices-owner-db-');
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
    await ctx.insertUser(USER, USER, 'owner@example.com');
    await new UserSettingRepository(ctx.db).upsertBaseCurrency(USER, 'USD');
    dir = getJournalDir(USER);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'main.ledger'), JOURNAL, 'utf-8');
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  const writeOwnerFile = (prices: string[]) =>
    fs.writeFile(
      path.join(dir, 'price-db.ledger'),
      [DECLARATIONS, ...prices, ''].join('\n'),
      'utf-8'
    );

  it('values Kirt through a manual USDT → KIRT rate and renders $ with its declared format', async () => {
    await writeOwnerFile([]);
    await new CommodityPriceRepository(ctx.db).insert([
      fetched('USDT', 'USD', 1, '2026-12-06T06:00:00Z'),
      fetched('BTC', 'USD', 90000, '2026-12-06T06:00:00Z'),
    ]);
    // What the Prices form stores: the commodity upper-cased.
    await new ManualPriceRepository(ctx.db).upsertMany([
      {
        userId: USER,
        symbol: 'USDT',
        quote: 'KIRT',
        price: 301.644,
        pricedAt: new Date('2026-12-06T12:00:00Z'),
      },
    ]);
    await push(USER);

    await service.regenerateUserPriceDb(USER);

    expect((await ledger(['commodities'])).split('\n')).toContain('KIRT');
    // The banner's own query: nothing is left unconverted.
    const banner = await ledger([
      'balance',
      '--flat',
      '--no-total',
      '-X',
      'USD',
    ]);
    expect(parseUnconverted(banner, 'USD')).toEqual([]);
    // 23,597.564 KIRT / 301.644 = $78.23; USDT as `$100.00`, not `USD100`.
    expect(await ledger(['bal', 'Assets:Bank', '-X', 'USD'])).toContain(
      '$78.23'
    );
    expect(await ledger(['bal', 'Assets:Crypto', '-X', 'USD'])).toContain(
      '$100.00'
    );
  });

  it("values Kirt from a price only the owner's file has, and the owner's price wins a same-day clash", async () => {
    await writeOwnerFile([
      'P 2026/12/01 USDT 400 KIRT',
      'P 2026/12/01 BTC 80000 USD',
    ]);
    await new CommodityPriceRepository(ctx.db).insert([
      fetched('USDT', 'USD', 1, '2026-12-01T06:00:00Z'),
      // Same day as the owner's lines: a pivot leg (rendered at midnight) and a
      // crypto row carrying its fetch time, which would otherwise win.
      fetched('USDT', 'KIRT', 301.644, '2026-12-01T06:00:00Z'),
      fetched('BTC', 'USD', 90000, '2026-12-01T16:29:00Z'),
    ]);
    await push(USER);

    await service.regenerateUserPriceDb(USER);

    // 23,597.564 KIRT / 400 = $58.99, not the fetched 301.644 rate's $78.23.
    expect(await ledger(['bal', 'Assets:Bank', '-X', 'USD'])).toContain(
      '$58.99'
    );
    expect(await ledger(['bal', 'Assets:Btc', '-X', 'USD'])).toContain(
      '$80,000.00'
    );
  });

  it('reads a generated file written before the aliases were known', async () => {
    // A generated file that still names the alias `USD`: the owner's file is
    // read first, so its `alias USD` exists before this line names it.
    await writeOwnerFile([]);
    await fs.writeFile(
      path.join(dir, 'generated-prices.ledger'),
      'P 2026/12/01 00:00:00 USDT 1 USD\n',
      'utf-8'
    );

    expect(await ledger(['bal', 'Assets:Crypto', '-X', 'USD'])).toContain(
      '$100.00'
    );
  });

  it('leaves the owner file out when the journal already includes it', async () => {
    await writeOwnerFile([]);
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      `include price-db.ledger\n${JOURNAL}`,
      'utf-8'
    );

    const layout = await journalRepo.ensureLayout(USER);
    expect(layout.userPriceDbPath).toBeNull();
    expect((await ledger(['commodities'])).split('\n')).toContain('KIRT');
  });

  it('still hands the owner file over when only a pattern include could match it', async () => {
    await writeOwnerFile([]);
    await fs.writeFile(
      path.join(dir, 'Personal Accounts.ledger'),
      JOURNAL,
      'utf-8'
    );
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      'include Personal Accounts.ledger\n',
      'utf-8'
    );

    const layout = await journalRepo.ensureLayout(USER);
    expect(layout.userPriceDbPath).toBe(path.join(dir, 'price-db.ledger'));
  });

  it('ignores an include in a sibling ledger never opens', async () => {
    // `2026*.ledger` makes `old-main.ledger` a judged file, but ledger never
    // reads it, so its `include price-db.ledger` does not count.
    await writeOwnerFile([]);
    await fs.writeFile(path.join(dir, '2026-01.ledger'), JOURNAL, 'utf-8');
    await fs.writeFile(
      path.join(dir, 'old-main.ledger'),
      'include price-db.ledger\n',
      'utf-8'
    );
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      'include 2026*.ledger\n',
      'utf-8'
    );

    const layout = await journalRepo.ensureLayout(USER);
    expect(layout.userPriceDbPath).toBe(path.join(dir, 'price-db.ledger'));
  });

  it('leaves the owner file out when a file a pattern include reads includes it', async () => {
    await writeOwnerFile([]);
    await fs.writeFile(
      path.join(dir, '2026-01.ledger'),
      `include price-db.ledger\n${JOURNAL}`,
      'utf-8'
    );
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      'include 2026*.ledger\n',
      'utf-8'
    );

    const layout = await journalRepo.ensureLayout(USER);
    expect(layout.userPriceDbPath).toBeNull();
    expect((await ledger(['commodities'])).split('\n')).toContain('KIRT');
  });

  it('leaves the owner file out when a POSIX-class pattern include reads a file that includes it', async () => {
    await writeOwnerFile([]);
    await fs.writeFile(
      path.join(dir, '2026-01.ledger'),
      `include price-db.ledger\n${JOURNAL}`,
      'utf-8'
    );
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      'include [[:digit:]]*.ledger\n',
      'utf-8'
    );

    const layout = await journalRepo.ensureLayout(USER);
    expect(layout.userPriceDbPath).toBeNull();
    expect((await ledger(['commodities'])).split('\n')).toContain('KIRT');
  });

  it('leaves the owner file out when the journal includes it in another case', async () => {
    // ledger matches the name ignoring case, so it reads price-db.ledger.
    await writeOwnerFile([]);
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      `include Price-DB.ledger\n${JOURNAL}`,
      'utf-8'
    );

    const layout = await journalRepo.ensureLayout(USER);
    expect(layout.userPriceDbPath).toBeNull();
    expect((await ledger(['commodities'])).split('\n')).toContain('KIRT');
  });

  it("lets the owner's price win a same-day clash when the journal includes the file", async () => {
    await writeOwnerFile(['P 2026/12/01 BTC 80000 USD']);
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      `include price-db.ledger\n${JOURNAL}`,
      'utf-8'
    );
    await new CommodityPriceRepository(ctx.db).insert([
      fetched('BTC', 'USD', 90000, '2026-12-01T16:29:00Z'),
    ]);
    await push(USER);

    await service.regenerateUserPriceDb(USER);

    expect(await ledger(['bal', 'Assets:Btc', '-X', 'USD'])).toContain(
      '$80,000.00'
    );
  });

  it('matches owner prices written in any amount format ledger reads', async () => {
    await writeOwnerFile(['P 2026/12/01 BTC $80,000']);
    await new CommodityPriceRepository(ctx.db).insert([
      fetched('BTC', 'USD', 90000, '2026-12-01T16:29:00Z'),
    ]);
    await push(USER);

    await service.regenerateUserPriceDb(USER);

    expect(await ledger(['bal', 'Assets:Btc', '-X', 'USD'])).toContain(
      '$80,000.00'
    );
  });
});
