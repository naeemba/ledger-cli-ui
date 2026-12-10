import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommodityDefinitionService } from './service';
import { DEFINITIONS_NAME, getJournalDir } from '@/lib/journal/layout';
import { JournalRepository } from '@/lib/journal/repository';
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
// The first read's price rebuild goes through the app-wide database, which the
// test database does not share; the default does not depend on it.
vi.mock('@/lib/prices/firstRead', () => ({
  rebuildPriceDbOnFirstRead: async () => {},
}));

const USER = 'default-user';

describe('the journal default commodity', () => {
  let ctx: TestDbContext;
  let service: CommodityDefinitionService;
  let dir: string;

  const journal = async (text: string) => {
    await fs.writeFile(path.join(dir, 'main.ledger'), text, 'utf-8');
    await push(USER, { refreshShares: false });
  };

  beforeEach(async () => {
    ctx = await setupTestDb('commodities-default-');
    await ctx.insertUser(USER, 'Test', 'default@example.com');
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

  it('is the commodity marked default', async () => {
    await journal(SEVERAL_COMMODITIES_JOURNAL);
    expect(await service.defaultSymbol(USER)).toBe('KIRT');
  });

  it('is what ledger folds a default on an alias into', async () => {
    const text = `commodity KIRT
    alias Kirt
commodity Kirt
    default

2026-01-02 Lunch
    Expenses:Food    5 Kirt
    Assets:Bank
`;
    // ledger reads `commodity Kirt` as KIRT: one commodity, no Kirt.
    expect(await withLedgerJournal(text, (run) => run(['commodities']))).toBe(
      'KIRT\n'
    );
    await journal(text);
    expect(await service.defaultSymbol(USER)).toBe('KIRT');
  });

  it('prefers the one set on the Commodities page over a hand-written one', async () => {
    await fs.writeFile(
      path.join(dir, DEFINITIONS_NAME),
      'commodity USD\n    default\n',
      'utf-8'
    );
    await journal('commodity KIRT\n    default\n');
    expect(await service.defaultSymbol(USER)).toBe('USD');
  });

  it('is the one marked in price-db.ledger when the Commodities page sets none', async () => {
    await fs.writeFile(
      path.join(dir, DEFINITIONS_NAME),
      'commodity USD\n',
      'utf-8'
    );
    await fs.writeFile(
      path.join(dir, 'price-db.ledger'),
      'commodity KIRT\n    default\n\nP 2026-01-01 USD 100000 KIRT\n',
      'utf-8'
    );
    await journal(
      '2026-01-02 Lunch\n    Expenses:Food    5 KIRT\n    Assets:Bank\n'
    );
    expect(await service.defaultSymbol(USER)).toBe('KIRT');
  });

  it('moves to the one set on the Commodities page off an opaque block', async () => {
    const definitions = path.join(dir, DEFINITIONS_NAME);
    // The comment line makes the KIRT block opaque.
    await fs.writeFile(
      definitions,
      'commodity KIRT\n    ; hand note\n    default\n',
      'utf-8'
    );
    await journal(
      '2026-01-02 Lunch\n    Expenses:Food    5 KIRT\n    Assets:Bank\n'
    );
    const result = await service.create(USER, {
      symbol: 'USD',
      note: '',
      aliases: [],
      decimalPlaces: null,
      nomarket: false,
      isDefault: true,
    });
    expect(result).toEqual({ ok: true });
    expect(await service.defaultSymbol(USER)).toBe('USD');
    expect(await fs.readFile(definitions, 'utf-8')).toContain(
      'commodity KIRT\n    ; hand note\n'
    );
  });

  it('moves to an opaque block whose raw edit adds default', async () => {
    const definitions = path.join(dir, DEFINITIONS_NAME);
    await fs.writeFile(
      definitions,
      'commodity USD\n    default\n\ncommodity ZAR\n    ; hand note\n',
      'utf-8'
    );
    await journal(
      '2026-01-02 Lunch\n    Expenses:Food    5 ZAR\n    Assets:Bank\n'
    );
    const result = await service.update(USER, 'ZAR', {
      raw: 'commodity ZAR\n    ; hand note\n    default',
    });
    expect(result).toEqual({ ok: true });
    expect(await service.defaultSymbol(USER)).toBe('ZAR');
  });

  it('moves to a second block a raw edit adds as default', async () => {
    const definitions = path.join(dir, DEFINITIONS_NAME);
    await fs.writeFile(
      definitions,
      'commodity USD\n    default\n\ncommodity ZAR\n    ; hand note\n',
      'utf-8'
    );
    await journal(
      '2026-01-02 Lunch\n    Expenses:Food    5 ZAR\n    Assets:Bank\n'
    );
    const result = await service.update(USER, 'ZAR', {
      raw: 'commodity ZAR\n    ; hand note\n\ncommodity ZZZ\n    default',
    });
    expect(result).toEqual({ ok: true });
    expect(await service.defaultSymbol(USER)).toBe('ZZZ');
  });

  it('is null when no commodity is marked default', async () => {
    await journal('commodity USD\ncommodity KIRT\n');
    expect(await service.defaultSymbol(USER)).toBeNull();
  });
});
