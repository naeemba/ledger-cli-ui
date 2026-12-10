import { cache } from 'react';
import 'server-only';
import { holdingsArgs } from './holdings';
import { requireUser } from '@/lib/auth/require-user';
import { journalRepository } from '@/lib/journal';
import { commodityMappingRepository } from '@/lib/prices';
import { readCommodityDeclarations } from '@/lib/prices/journalDeclarations';
import { getBaseCurrency } from '@/lib/settings';
import runLedger from '@/utils/runLedger';

/**
 * The ledger query and limit selecting the user's holdings: every asset
 * posting whose commodity is not cash (see {@link holdingsArgs}). No account
 * prefix to configure, so crypto under `Assets:Crypto` shows wherever it sits.
 */
export const getHoldingsArgs = cache(async (): Promise<string[]> => {
  const user = await requireUser();
  const [commodities, base, declarations, kinds] = await Promise.all([
    // Same args as getAvailableCurrencies, so the two share a cached run;
    // its parsed list is not reused because it folds case-variants of the base.
    runLedger(['commodities']),
    getBaseCurrency(),
    journalRepository
      .ensureLayoutCached(user.id)
      .then((layout) => readCommodityDeclarations(journalRepository, layout))
      .catch(() => ({
        aliasMap: new Map<string, string>(),
        journalDefault: null,
      })),
    commodityMappingRepository.mapForUser(user.id),
  ]);
  return holdingsArgs(
    commodities.split('\n').filter((line) => line.trim()),
    { base, ...declarations, kinds }
  );
});
