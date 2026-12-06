import { promises as fs } from 'fs';
import path from 'path';
import { ManualPriceRepository } from './manualRepository';
import { CommodityMappingRepository } from './mappingRepository';
import {
  CommodityPriceRepository,
  PriceFetchRunRepository,
} from './repository';
import { PriceService } from './service';
import { getJournalDir } from '@/lib/journal/layout';
import { JournalRepository } from '@/lib/journal/repository';
import { UserSettingRepository } from '@/lib/settings/repository';
import { push } from '@/lib/storage';
import type { TestDbContext } from '@/lib/test-utils/db';

/** A PriceService wired to real repositories on the test database. */
export const makePriceService = (
  ctx: TestDbContext,
  journalRepo: JournalRepository = new JournalRepository(ctx.db)
) =>
  new PriceService({
    db: ctx.db,
    commodityRepo: new CommodityPriceRepository(ctx.db),
    runRepo: new PriceFetchRunRepository(ctx.db),
    journalRepo,
    manualRepo: new ManualPriceRepository(ctx.db),
    mappingRepo: new CommodityMappingRepository(ctx.db),
    settingRepo: new UserSettingRepository(ctx.db),
  });

/** A user with a base currency and a canonical journal holding `postings`. */
export const seedUser = async (
  ctx: TestDbContext,
  id: string,
  postings: string,
  baseCurrency: string
) => {
  await ctx.insertUser(id, id, `${id}@example.com`);
  await new UserSettingRepository(ctx.db).upsertBaseCurrency(id, baseCurrency);
  const dir = getJournalDir(id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'main.ledger'), postings, 'utf-8');
  // A rebuild pulls the canonical journal first; one only on disk is wiped.
  await push(id);
};
