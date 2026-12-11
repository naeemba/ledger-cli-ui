import { promises as fs } from 'fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getHighestExpense,
  getSafeToSpend,
  highestExpenseArgs,
} from './Dashboard.utils';
import {
  monthTotalArgs,
  SPENT_QUERY,
} from '@/features/notebook/notebookLedger';
import { getCashArgs } from '@/lib/commodities/assetArgs';
import {
  DEFAULT_MAIN,
  getJournalDir,
  PRICE_DB_NAME,
} from '@/lib/journal/layout';
import { JournalRepository } from '@/lib/journal/repository';
import { loadNetWorthRows } from '@/lib/netWorth/load';
import { getObjectStore, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { startOfMonth, toISODate } from '@/utils/date';
import runLedger from '@/utils/runLedger';

// The real runLedger and layout, with only the request plumbing stubbed, so
// the Dashboard's figures come from the same files a page render would hand
// ledger: the journal pulled from storage onto a cold local cache.
const state = vi.hoisted(() => ({ repo: null as unknown as object }));
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  unstable_cache: (run: unknown) => run,
}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  connection: async () => {},
}));
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'owner' }),
  getOptionalUser: async () => ({ id: 'owner' }),
}));
vi.mock('@/lib/journal', () => ({
  journalRepository: new Proxy(
    {},
    {
      get: (_target, name) => {
        const value = Reflect.get(state.repo, name);
        return typeof value === 'function' ? value.bind(state.repo) : value;
      },
    }
  ),
}));
// The rebuild and the price mappings read the app-wide database, which the
// test database does not share.
vi.mock('@/lib/prices/firstRead', () => ({
  rebuildPriceDbOnFirstRead: async () => {},
}));
vi.mock('@/lib/prices', () => ({
  commodityMappingRepository: { mapForUser: async () => new Map() },
}));

// Shaped like the owner's: price-db.ledger declares the commodities, their
// aliases and the default, and holds the prices; main.ledger only posts, in
// the aliases.
const PRICE_DB = `commodity KIRT
    alias Kirt
    default
commodity AU$
    alias AUD

P 2026/01/01 AU$ 1000 KIRT
`;

const month = toISODate(startOfMonth(new Date()));
const MAIN = `${month} Opening balances
    Assets:Blubank       2000 Kirt
    Assets:Bank           300 AUD
    Equity:Opening

${month} Groceries
    Expenses:Food          50 Kirt
    Assets:Blubank

${month} Flight
    Expenses:Travel       100 AUD
    Assets:Bank
`;

describe('Dashboard on a journal whose declarations live in price-db.ledger', () => {
  let ctx: TestDbContext;

  beforeEach(async () => {
    ctx = await setupTestDb('dashboard-owner-');
    await ctx.insertUser('owner', 'Owner', 'owner@example.com');
    state.repo = new JournalRepository(ctx.db);
    resetObjectStore();
    await fs.rm(getJournalDir('owner'), { recursive: true, force: true });
    const store = getObjectStore();
    await store.put(`journals/owner/${DEFAULT_MAIN}`, Buffer.from(MAIN));
    await store.put(`journals/owner/${PRICE_DB_NAME}`, Buffer.from(PRICE_DB));
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
    resetObjectStore();
    await fs.rm(getJournalDir('owner'), { recursive: true, force: true });
  });

  it('converts every figure to KIRT through the aliases', async () => {
    const tomorrow = toISODate(new Date(Date.now() + 24 * 60 * 60 * 1000));
    const horizon = toISODate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));
    // Started together, as the Dashboard starts them: the cash rule reads the
    // layout while the first run is still pulling.
    const [spent, highest, safeToSpend, netWorth] = await Promise.all([
      runLedger(monthTotalArgs(SPENT_QUERY, 'KIRT'), { sortByDate: false }),
      runLedger(highestExpenseArgs('KIRT')).then(getHighestExpense),
      getSafeToSpend('KIRT', tomorrow, horizon, getCashArgs()),
      loadNetWorthRows('KIRT'),
    ]);

    // 50 Kirt + 100 AUD at 1000 KIRT.
    expect(spent.trim()).toBe('100050 KIRT');
    expect(highest).toEqual({
      top: {
        account: 'Expenses:Travel',
        amount: '100000 KIRT',
        inBaseCurrency: true,
      },
      unconverted: [],
    });
    // 1950 Kirt in Blubank + 200 AUD in Bank.
    expect(safeToSpend.amounts).toEqual(['201950 KIRT']);
    expect(netWorth.at(-1)?.amount).toBe('201950 KIRT');
  });
});
