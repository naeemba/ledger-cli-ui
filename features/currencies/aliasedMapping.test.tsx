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
  let context: TestDbContext;

  beforeEach(async () => {
    resetObjectStore();
    context = await setupTestDb('currencies-aliased-mapping-');
    services.journalRepository = new JournalRepository(context.db);
    services.priceService = makePriceService(
      context,
      services.journalRepository
    );
    services.commodityMappingRepository = new CommodityMappingRepository(
      context.db
    );
  });

  afterEach(async () => {
    await teardownTestDb(context);
    resetObjectStore();
  });

  it.each([
    { alias: 'AUD', journal: SEVERAL_COMMODITIES_JOURNAL },
    {
      alias: 'aud',
      journal: SEVERAL_COMMODITIES_JOURNAL.replace('300 AUD', '300 aud'),
    },
  ])(
    'names AU$ as the journal does, keyed by its pricing symbol AUD (alias $alias)',
    async ({ alias, journal }) => {
      const declaration = `commodity AU$\n    alias ${alias}\n`;
      // The AU$ declaration lives in the owner's price-db.ledger.
      await seedUser(
        context,
        USER,
        journal.replace(AUD_DECLARATION, ''),
        'USD'
      );
      await fs.writeFile(
        path.join(getJournalDir(USER), 'price-db.ledger'),
        declaration,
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
      expect(html).toContain('>AU$</td>');
      expect(html).not.toContain('AUD (fiat)');
      expect(html).not.toContain('>AUD<');
    }
  );

  it('keeps a row keyed by a non-pricing alias under its own symbol', async () => {
    // IRT was posted, and mapped, before `commodity Toman` / `alias IRT` was
    // declared. Toman prices as TOMAN, so the stale IRT row must not read as
    // a second TOMAN.
    await seedUser(
      context,
      USER,
      SEVERAL_COMMODITIES_JOURNAL + '\ncommodity Toman\n    alias IRT\n',
      'USD'
    );
    await services.commodityMappingRepository!.upsert({
      userId: USER,
      symbol: 'IRT',
      kind: 'fiat',
      providerId: 'IRT',
      source: 'auto',
    });

    const rows = await listMappingsAction();
    expect(rows.find((row) => row.symbol === 'IRT')?.name).toBe('IRT');
  });
});
