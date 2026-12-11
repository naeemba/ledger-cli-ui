import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommodityDefinitionService } from './service';
import { getJournalDir } from '@/lib/journal/layout';
import { JournalRepository } from '@/lib/journal/repository';
import type { PriceService } from '@/lib/prices/service';
import { makePriceService, seedUser } from '@/lib/prices/testHelpers';
import { push, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);
// The real gate reads the crypto row through the app-wide database, which the
// test database does not share. This user has no encryption.
vi.mock('@/lib/crypto/gate', () => ({ cryptoStatus: async () => 'unset' }));

const USER = 'nomarket-user';
const AU_BLOCK = 'commodity AU$\n    alias AUD\n';

// The owner's shape: price-db.ledger declares the aliased commodity with
// `nomarket`, and holds its prices; main.ledger does not declare it again
// (ledger aborts on an alias declared twice).
const PRICE_DB = `${AU_BLOCK}    nomarket
commodity BTC
\tformat BTC 1,000.00

P 2026/07/01 AUD 0.5 USD
P 2026/07/02 AU$ 0.6 USD
`;

describe('CommodityDefinitionService.setNomarket', () => {
  let ctx: TestDbContext;
  let prices: PriceService;
  let service: CommodityDefinitionService;
  const priceDb = () => path.join(getJournalDir(USER), 'price-db.ledger');
  const readPriceDb = () => fs.readFile(priceDb(), 'utf-8');

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('commodities-nomarket-');
    const journalRepository = new JournalRepository(ctx.db);
    prices = makePriceService(ctx, journalRepository);
    service = new CommodityDefinitionService(journalRepository, (userId) =>
      prices.writeUserPriceDb(userId)
    );
    await fs.rm(getJournalDir(USER), { recursive: true, force: true });
    await seedUser(
      ctx,
      USER,
      SEVERAL_COMMODITIES_JOURNAL.replace(AU_BLOCK, ''),
      'USD'
    );
    await fs.writeFile(priceDb(), PRICE_DB, 'utf-8');
    await push(USER);
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
    await fs.rm(getJournalDir(USER), { recursive: true, force: true });
  });

  it('unticking removes only the nomarket line, and the history shows', async () => {
    expect(await prices.listPriceHistory(USER, 'AU$')).toEqual([]);

    expect(
      await service.setNomarket(USER, 'price-db.ledger', 'AU$', false)
    ).toEqual({ ok: true });
    expect(await readPriceDb()).toBe(PRICE_DB.replace('    nomarket\n', ''));
    const row = (await service.list(USER)).find((r) => r.symbol === 'AU$');
    expect(row).toMatchObject({ file: 'price-db.ledger', nomarket: false });
    expect((await prices.listPriceHistory(USER, 'AU$')).length).toBeGreaterThan(
      0
    );

    // Ticking puts the line back where it was, in the block's own indent.
    expect(
      await service.setNomarket(USER, 'price-db.ledger', 'AU$', true)
    ).toEqual({ ok: true });
    expect(await readPriceDb()).toBe(PRICE_DB);
  });

  it('adds nomarket last in a tab-indented block', async () => {
    expect(
      await service.setNomarket(USER, 'price-db.ledger', 'BTC', true)
    ).toEqual({ ok: true });
    expect(await readPriceDb()).toBe(
      PRICE_DB.replace('1,000.00\n', '1,000.00\n\tnomarket\n')
    );
  });

  it('refuses an unlisted file or a missing symbol, and leaves the file', async () => {
    expect(
      await service.setNomarket(USER, '../main.ledger', 'AU$', false)
    ).toEqual({ ok: false, message: '../main.ledger is not editable' });
    expect(
      await service.setNomarket(USER, 'price-db.ledger', 'ETH', true)
    ).toEqual({
      ok: false,
      message: 'ETH is not defined in price-db.ledger',
    });
    expect(await readPriceDb()).toBe(PRICE_DB);
  });
});
