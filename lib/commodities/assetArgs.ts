import { cache } from 'react';
import 'server-only';
import { cashArgs, holdingsArgs, type CashContext } from './cash';
import { requireUser } from '@/lib/auth/require-user';
import { env } from '@/lib/env';
import { journalRepository } from '@/lib/journal';
import { commodityMappingRepository } from '@/lib/prices';
import { readCommodityDeclarations } from '@/lib/prices/journalDeclarations';
import runLedger from '@/utils/runLedger';

/** The journal's commodities and what decides which of them are cash. */
const loadCashContext = cache(
  async (): Promise<{ commodities: string[]; context: CashContext }> => {
    const user = await requireUser();
    const [commodities, declarations, kinds] = await Promise.all([
      // Same args as getAvailableCurrencies, so the two share a cached run;
      // its parsed list is not reused because it folds case-variants of the base.
      runLedger(['commodities']),
      journalRepository
        .ensureLayoutCached(user.id)
        .then((layout) => readCommodityDeclarations(journalRepository, layout))
        .catch(() => ({
          aliasMap: new Map<string, string>(),
          journalDefault: null,
        })),
      commodityMappingRepository.mapForUser(user.id),
    ]);
    return {
      commodities: commodities.split('\n').filter((line) => line.trim()),
      context: { ...declarations, kinds },
    };
  }
);

/**
 * The ledger query and limit selecting the user's holdings: every asset
 * posting whose commodity is not cash (see {@link holdingsArgs}). No account
 * prefix to configure, so crypto under `Assets:Crypto` shows wherever it sits.
 */
export const getHoldingsArgs = async (): Promise<string[]> => {
  const { commodities, context } = await loadCashContext();
  return holdingsArgs(commodities, context);
};

/**
 * The ledger query and limit selecting the user's spendable cash (see
 * {@link cashArgs}), leaving out `PORTFOLIO_ACCOUNT_PREFIX`.
 */
export const getCashArgs = async (): Promise<string[]> => {
  const { commodities, context } = await loadCashContext();
  return cashArgs(commodities, context, env.PORTFOLIO_ACCOUNT_PREFIX);
};
