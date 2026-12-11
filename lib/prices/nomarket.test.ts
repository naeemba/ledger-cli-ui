import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readCommodityDeclarations } from './journalDeclarations';
import { isNomarket, markNomarket } from './nomarket';
import type { PriceService } from './service';
import { makePriceService, seedUser } from './testHelpers';
import { getJournalDir } from '@/lib/journal/layout';
import { JournalRepository } from '@/lib/journal/repository';
import { push, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

vi.mock('@/lib/crypto/gate', () => ({ cryptoStatus: async () => 'unset' }));

const USER = 'u-nomarket';

// The owner's price-db.ledger marks BTC nomarket and prices both BTC and EUR.
const PRICE_DB = `commodity BTC
    nomarket

P 2026-07-01 BTC 40000 USD
P 2026-07-01 EUR 1.1 USD
`;

describe('a commodity declared nomarket', () => {
  let ctx: TestDbContext;
  let service: PriceService;
  let journalRepository: JournalRepository;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('prices-nomarket-');
    journalRepository = new JournalRepository(ctx.db);
    service = makePriceService(ctx, journalRepository);
    await seedUser(ctx, USER, SEVERAL_COMMODITIES_JOURNAL, 'USD');
    await fs.writeFile(
      path.join(getJournalDir(USER), 'price-db.ledger'),
      PRICE_DB,
      'utf-8'
    );
    await push(USER);
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  it('has no price history in ledger, and its row says why', async () => {
    const declarations = await readCommodityDeclarations(
      journalRepository,
      await journalRepository.ensureLayout(USER)
    );
    expect(declarations.nomarket).toEqual(['BTC']);

    // ledger's `prices` report skips BTC; EUR's identical P line shows.
    expect(await service.listPriceHistory(USER, 'BTC')).toEqual([]);
    expect(await service.listPriceHistory(USER, 'EUR')).toEqual([
      { date: '2026-07-01', price: 1.1, quote: 'USD' },
    ]);

    const rows = markNomarket(
      await service.listKnownPrices(USER),
      declarations
    );
    const sourceOf = (symbol: string) =>
      rows.find((row) => row.symbol === symbol)?.source;
    expect(sourceOf('BTC')).toBe('nomarket');
    expect(sourceOf('EUR')).toBe('journal');
  });
});

describe('isNomarket', () => {
  const aliasMap = new Map([
    ['Kirt', 'KIRT'],
    ['AUD', 'AU$'],
  ]);

  it('matches a commodity by any of its names, quoted or not', () => {
    expect(isNomarket('KIRT', { aliasMap, nomarket: ['Kirt'] })).toBe(true);
    expect(isNomarket('AU$', { aliasMap, nomarket: ['AUD'] })).toBe(true);
    expect(isNomarket('"1INCH"', { aliasMap, nomarket: ['1INCH'] })).toBe(true);
    expect(isNomarket('EUR', { aliasMap, nomarket: ['BTC'] })).toBe(false);
  });
});
