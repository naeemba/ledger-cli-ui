import 'server-only';
import { priceService } from './index';
import { getBaseCurrency } from '@/lib/settings';

/**
 * Fetch what the user's journal newly prices and rebuild their price file now,
 * for the display currency this request uses (a session-only one included),
 * rather than at the next daily run: after an import, and after a commodity or
 * alias is saved (`commodity AU$` / `alias AUD`). Never throws: refreshUser
 * logs a failed fetch or rebuild, since the caller's own change worked.
 */
export const refreshUserForDisplay = async (userId: string): Promise<void> =>
  priceService.refreshUser(userId, await getBaseCurrency());
