import 'server-only';
import { priceService } from '@/lib/prices';
import { getBaseCurrency } from '@/lib/settings';

/**
 * A saved commodity or alias changes what the journal's commodities are priced
 * under (`commodity AU$` / `alias AUD`), so fetch what is newly priceable and
 * rebuild the price file now rather than at the next daily run. Never throws:
 * refreshUser logs a failed fetch or rebuild, since the save itself worked.
 */
export const repriceAfterSave = async (userId: string): Promise<void> =>
  priceService.refreshUser(userId, await getBaseCurrency());
