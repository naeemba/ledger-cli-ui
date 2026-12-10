'use server';

import type { JournalMapping } from './buildCommoditySuggestions';
import { requireUser } from '@/lib/auth/require-user';
import { journalRepository } from '@/lib/journal';
import { commodityMappingRepository } from '@/lib/prices';
import { aliasesByCommodity } from '@/lib/prices/definitions';
import { readCommodityAliasMap } from '@/lib/prices/journalDeclarations';
import { rateLimit, READ } from '@/lib/rate-limit';
import { getAvailableCurrencies } from '@/lib/settings/getAvailableCurrencies';

/**
 * The invariant-per-session inputs to a commodity search: the journal's own
 * commodity symbols and the user's saved mappings. Both are fixed for the life
 * of an open picker, so the combobox loads this once on open and threads it into
 * every subsequent {@link searchCommoditiesAction} call — keeping the `ledger
 * commodities` subprocess and the mappings query off the per-keystroke path.
 */
export type CommodityContext = {
  journal: string[];
  mappings: Map<string, JournalMapping>;
  /** Each journal commodity's aliases: `AU$` is found by typing `AUD`. */
  aliases: Record<string, string[]>;
};

export async function loadCommodityContextAction(): Promise<CommodityContext> {
  const user = await requireUser();
  if (!rateLimit(READ, user.id).allowed) {
    return { journal: [], mappings: new Map(), aliases: {} };
  }

  const [{ currencies }, mappings, aliasMap] = await Promise.all([
    getAvailableCurrencies(),
    commodityMappingRepository.mapForUser(user.id),
    journalRepository
      .ensureLayoutCached(user.id)
      .then((layout) => readCommodityAliasMap(journalRepository, layout))
      // Without them the picker still lists the journal's currencies.
      .catch(() => new Map<string, string>()),
  ]);

  return {
    journal: currencies,
    mappings,
    aliases: aliasesByCommodity(aliasMap),
  };
}
