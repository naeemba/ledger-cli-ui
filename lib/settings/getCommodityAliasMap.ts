import { cache } from 'react';
import 'server-only';
import { getOptionalUser } from '@/lib/auth/require-user';
import { journalRepository } from '@/lib/journal';
import {
  readCommodityDeclarations,
  type CommodityDeclarations,
} from '@/lib/prices/journalDeclarations';

const NONE: CommodityDeclarations = {
  aliasMap: new Map(),
  journalDefault: null,
};

/**
 * The signed-in user's commodity declarations, read once per request; none
 * when there is no user or the journal cannot be read.
 */
export const getCommodityDeclarations = cache(
  async (): Promise<CommodityDeclarations> => {
    const user = await getOptionalUser();
    if (!user) return NONE;
    return journalRepository
      .ensureLayoutCached(user.id)
      .then((layout) => readCommodityDeclarations(journalRepository, layout))
      .catch(() => NONE);
  }
);

/**
 * The alias → commodity map (`AUD` → `AU$`). ledger prints a commodity by its
 * own name, never an alias, so anything shown beside ledger's output resolves
 * through this (see commodityName).
 */
export const getCommodityAliasMap = async (): Promise<Map<string, string>> =>
  (await getCommodityDeclarations()).aliasMap;
