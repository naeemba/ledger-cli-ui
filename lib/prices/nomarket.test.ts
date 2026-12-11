import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readCommodityDeclarations } from './journalDeclarations';
import type { KnownPrice } from './knownPrices';
import { markNomarket, nomarketDeclaration } from './nomarket';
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
    expect(declarations.nomarket).toEqual([
      { symbol: 'BTC', file: 'price-db.ledger' },
    ]);

    // ledger's `prices` report skips BTC; EUR's identical P line shows.
    expect(await service.listPriceHistory(USER, 'BTC')).toEqual([]);
    expect(await service.listPriceHistory(USER, 'EUR')).toEqual([
      { date: '2026-07-01', price: 1.1, quote: 'USD' },
    ]);

    const rows = markNomarket(
      await service.listKnownPrices(USER),
      declarations
    );
    const rowOf = (symbol: string) => rows.find((row) => row.symbol === symbol);
    expect(rowOf('BTC')).toMatchObject({
      source: 'nomarket',
      nomarket: { files: ['price-db.ledger'] },
    });
    expect(rowOf('EUR')?.source).toBe('journal');
  });
});

describe('nomarketDeclaration', () => {
  const aliasMap = new Map([
    ['Kirt', 'KIRT'],
    ['AUD', 'AU$'],
  ]);
  const marked = (...symbols: string[]) =>
    symbols.map((symbol) => ({ symbol, file: 'definitions.ledger' }));

  it('matches a commodity by any of its names, quoted or not', () => {
    const editable = { files: ['definitions.ledger'] };
    expect(
      nomarketDeclaration('KIRT', { aliasMap, nomarket: marked('Kirt') })
    ).toEqual(editable);
    expect(
      nomarketDeclaration('AU$', { aliasMap, nomarket: marked('AUD') })
    ).toEqual(editable);
    expect(
      nomarketDeclaration('"1INCH"', { aliasMap, nomarket: marked('1INCH') })
    ).toEqual(editable);
    expect(
      nomarketDeclaration('EUR', { aliasMap, nomarket: marked('BTC') })
    ).toBeUndefined();
  });

  it('names every file that sets the flag, each once', () => {
    const nomarket = [
      ...marked('BTC', 'BTC'),
      { symbol: 'BTC', file: 'price-db.ledger' },
    ];
    expect(nomarketDeclaration('BTC', { aliasMap, nomarket })).toEqual({
      files: ['definitions.ledger', 'price-db.ledger'],
    });
  });
});

describe('markNomarket', () => {
  const row = (overrides: Partial<KnownPrice>): KnownPrice => ({
    symbol: 'USD',
    price: null,
    quote: null,
    date: null,
    ageDays: null,
    stale: false,
    source: 'none',
    ...overrides,
  });
  const everything = {
    aliasMap: new Map<string, string>(),
    nomarket: ['USD', 'AU$'].map((symbol) => ({
      symbol,
      file: 'definitions.ledger',
    })),
  };

  it('leaves the base row and a dated row alone', () => {
    const rows = [
      row({ source: 'base' }),
      row({
        symbol: 'AU$',
        price: 0.66,
        quote: 'USD',
        date: '2026-07-01',
        source: 'fetched',
      }),
    ];
    expect(markNomarket(rows, everything)).toEqual(rows);
  });
});
