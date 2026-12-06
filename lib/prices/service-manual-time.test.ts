import { promises as fs } from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ManualPriceRepository } from './manualRepository';
import { browserUtcOffsetMinutes } from './manualSchema';
import { CommodityMappingRepository } from './mappingRepository';
import {
  CommodityPriceRepository,
  PriceFetchRunRepository,
} from './repository';
import { PriceService } from './service';
import { getJournalDir } from '@/lib/journal/layout';
import { JournalRepository } from '@/lib/journal/repository';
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

// The owner's browser: Asia/Tehran, +03:30 all year.
const TEHRAN = 'Asia/Tehran';
const TEHRAN_OFFSET = 210;

describe('a manual rate typed in a browser east of UTC', () => {
  let ctx: TestDbContext;
  let service: PriceService;
  let journalRepo: JournalRepository;
  const originalTimeZone = process.env.TZ;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('prices-manual-time-');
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
    await ctx.insertUser('owner', 'owner', 'owner@example.com');
    await new UserSettingRepository(ctx.db).upsertBaseCurrency('owner', 'USD');
    const dir = getJournalDir('owner');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      '2026/01/01 X\n  Assets:Cash  100 KIRT\n  Income\n',
      'utf-8'
    );
    await push('owner');
  });

  afterEach(async () => {
    process.env.TZ = originalTimeZone;
    await teardownTestDb(ctx);
    resetObjectStore();
  });

  const valueInUsd = (...extra: string[]) =>
    runLedgerForUser(
      'owner',
      ['bal', '-X', 'USD', 'Assets', '--flat', ...extra],
      journalRepo
    );

  it('reads the offset the way the browser reports it', () => {
    process.env.TZ = TEHRAN;
    expect(browserUtcOffsetMinutes('2026-12-06')).toBe(TEHRAN_OFFSET);
    expect(browserUtcOffsetMinutes('2026-12-06', '16:29')).toBe(TEHRAN_OFFSET);
  });

  it('applies a rate saved now with no time at once', async () => {
    // The browser's today at +03:30, which can be a day ahead of UTC's.
    const localToday = new Date(Date.now() + TEHRAN_OFFSET * 60_000)
      .toISOString()
      .slice(0, 10);
    const result = await service.addManualPrices('owner', {
      date: localToday,
      utcOffsetMinutes: TEHRAN_OFFSET,
      quote: 'USD',
      rows: [{ symbol: 'KIRT', price: 2 }],
    });
    expect(result).toEqual({ ok: true });
    // ledger's default now: a P line stamped after it would be ignored and the
    // balance left in KIRT.
    expect(await valueInUsd()).toContain('USD200');
  });

  it("applies a past-date rate from that local day's start", async () => {
    await service.addManualPrices('owner', {
      date: '2026-12-01',
      utcOffsetMinutes: TEHRAN_OFFSET,
      quote: 'USD',
      rows: [{ symbol: 'KIRT', price: 3 }],
    });
    // Local Dec 1 00:00 is Nov 30 20:30 UTC: priced by UTC midnight of Dec 1,
    // not yet at UTC midnight of Nov 30.
    expect(await valueInUsd('--now', '2026/12/01')).toContain('USD300');
    expect(await valueInUsd('--now', '2026/11/30')).toContain('100 KIRT');
  });
});
