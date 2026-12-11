import { cache } from 'react';
import 'server-only';
import { requireUser } from '@/lib/auth/require-user';
import { commodityDefinitionService } from '@/lib/commodities';
import {
  commodityName,
  getBaseCurrency,
  getCommodityAliasMap,
} from '@/lib/settings';

/**
 * The currency a new transaction starts in: the commodity the journal marks
 * `default`, else the base currency the reports are shown in.
 */
export const getEntryCurrency = cache(async (): Promise<string> => {
  const user = await requireUser();
  const [journalDefault, base, aliasMap] = await Promise.all([
    commodityDefinitionService.defaultSymbol(user.id),
    getBaseCurrency(),
    getCommodityAliasMap(),
  ]);
  return journalDefault ?? commodityName(base, aliasMap);
});
