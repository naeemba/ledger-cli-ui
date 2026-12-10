import { CommodityDefinitionService } from './service';
import { db } from '@/lib/db';
import { JournalRepository } from '@/lib/journal/repository';
import { priceService } from '@/lib/prices';

export { type CommodityDefinition, type CommodityBlock } from './blocks';
export {
  CommodityDefinitionService,
  type CommodityRow,
  type CommodityWriteResult,
} from './service';

export const commodityDefinitionService = new CommodityDefinitionService(
  new JournalRepository(db),
  (userId) => priceService.writeUserPriceDb(userId)
);
