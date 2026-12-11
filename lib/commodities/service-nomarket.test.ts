import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommodityDefinitionService } from './service';
import { getJournalDir } from '@/lib/journal/layout';
import { JournalRepository } from '@/lib/journal/repository';
import { PRICES_FORMAT } from '@/lib/prices/knownPrices';
import { push, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);
vi.mock('@/lib/prices/firstRead', () => ({
  rebuildPriceDbOnFirstRead: async () => {},
}));

const USER = 'nomarket-user';

// The owner's price-db.ledger marks BTC nomarket and prices both BTC and EUR.
const PRICE_DB = `commodity BTC
    nomarket

P 2026-07-01 BTC 40000 USD
P 2026-07-01 EUR 1.1 USD
`;

describe('commodities marked nomarket', () => {
  let ctx: TestDbContext;
  let service: CommodityDefinitionService;
  let dir: string;

  beforeEach(async () => {
    ctx = await setupTestDb('commodities-nomarket-');
    await ctx.insertUser(USER, 'Test', 'nomarket@example.com');
    service = new CommodityDefinitionService(new JournalRepository(ctx.db));
    resetObjectStore();
    dir = getJournalDir(USER);
    await fs.rm(dir, { recursive: true, force: true });
    await fs.mkdir(dir, { recursive: true });
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('are why ledger prices has no history for them', async () => {
    const prices = await withLedgerJournal(
      PRICE_DB + '\n' + SEVERAL_COMMODITIES_JOURNAL,
      (run) => run(['prices', '--prices-format', PRICES_FORMAT])
    );
    expect(prices).toBe('2026-07-01|1.1|USD\n');
  });

  it('are read off the price-db.ledger blocks', async () => {
    await fs.writeFile(path.join(dir, 'price-db.ledger'), PRICE_DB, 'utf-8');
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      SEVERAL_COMMODITIES_JOURNAL,
      'utf-8'
    );
    await push(USER, { refreshShares: false });
    expect([...(await service.nomarketSymbols(USER))]).toEqual(['BTC']);
  });

  it('name the commodity an alias block folds into', async () => {
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      SEVERAL_COMMODITIES_JOURNAL + '\ncommodity Kirt\n    nomarket\n',
      'utf-8'
    );
    await push(USER, { refreshShares: false });
    expect([...(await service.nomarketSymbols(USER))]).toEqual(['KIRT']);
  });
});
