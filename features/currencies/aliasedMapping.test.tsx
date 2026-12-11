import { renderToStaticMarkup } from 'react-dom/server';
import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CurrenciesView from './CurrenciesView';
import { listMappingsAction } from './actions/listMappings';
import { JournalRepository } from '@/lib/journal';
import { getJournalDir } from '@/lib/journal/layout';
import { readCommodityAliasMap } from '@/lib/prices/journalDeclarations';
import { CommodityMappingRepository } from '@/lib/prices/mappingRepository';
import type { PriceService } from '@/lib/prices/service';
import { makePriceService, seedUser } from '@/lib/prices/testHelpers';
import { push, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

const USER = 'u-aliased-mapping';
const AUD_DECLARATION = 'commodity AU$\n    alias AUD\n';

const services: {
  priceService?: PriceService;
  commodityMappingRepository?: CommodityMappingRepository;
  journalRepository?: JournalRepository;
} = {};

vi.mock('@/lib/crypto/gate', () => ({ cryptoStatus: async () => 'unset' }));
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: USER }),
}));
vi.mock('@/lib/prices', () => ({
  get priceService() {
    return services.priceService;
  },
  get commodityMappingRepository() {
    return services.commodityMappingRepository;
  },
}));
// The real reader caches per journal version through Next; this reads the
// same declarations straight from the user's files.
vi.mock('@/lib/settings/getCommodityDeclarations', () => ({
  getCommodityAliasMap: async () => {
    const repository = services.journalRepository!;
    return readCommodityAliasMap(
      repository,
      await repository.ensureLayout(USER)
    );
  },
}));

describe('the price mapping of a commodity declared by an alias', () => {
  let ctx: TestDbContext;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('currencies-aliased-mapping-');
    services.journalRepository = new JournalRepository(ctx.db);
    services.priceService = makePriceService(ctx, services.journalRepository);
    services.commodityMappingRepository = new CommodityMappingRepository(
      ctx.db
    );
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('names AU$ as the journal does, keyed by its pricing symbol AUD', async () => {
    // The AU$ / AUD declaration lives in the owner's price-db.ledger.
    await seedUser(
      ctx,
      USER,
      SEVERAL_COMMODITIES_JOURNAL.replace(AUD_DECLARATION, ''),
      'USD'
    );
    await fs.writeFile(
      path.join(getJournalDir(USER), 'price-db.ledger'),
      AUD_DECLARATION,
      'utf-8'
    );
    await push(USER);
    await services.commodityMappingRepository!.upsert({
      userId: USER,
      symbol: 'AUD',
      kind: 'fiat',
      providerId: 'AUD',
      source: 'auto',
    });

    const rows = await listMappingsAction();
    expect(rows.find((row) => row.symbol === 'AUD')).toMatchObject({
      name: 'AU$',
      kind: 'fiat',
      inUse: true,
    });

    const html = renderToStaticMarkup(<CurrenciesView rows={rows} />);
    expect(html).toContain('AU$ (fiat)');
    expect(html).not.toContain('AUD (fiat)');
  });
});
