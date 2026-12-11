import { cache } from 'react';
import 'server-only';
import { getOptionalUser } from '@/lib/auth/require-user';
import { journalRepository, type JournalLayout } from '@/lib/journal';
import { getJournalCacheTag } from '@/lib/journal/layout';
import {
  readCommodityDeclarations,
  type CommodityDeclarations,
} from '@/lib/prices/journalDeclarations';
import { unstable_cache } from 'next/cache';

const NONE: CommodityDeclarations = {
  aliasMap: new Map(),
  journalDefault: null,
};

// The header's currency picker asks on every page, so the read is cached per
// journal version, the way the declared-accounts reader in
// lib/transactions/suggestions.ts is. The map travels as entries: the cache
// stores JSON.
const buildDeclarationsReader = (tag: string, fingerprint: string) =>
  unstable_cache(
    async (layout: JournalLayout) => {
      const { aliasMap, journalDefault } = await readCommodityDeclarations(
        journalRepository,
        layout
      );
      return { aliases: [...aliasMap], journalDefault };
    },
    ['commodity-declarations', tag, fingerprint],
    { revalidate: 60, tags: [tag] }
  );

/**
 * The signed-in user's commodity declarations, read once per journal version;
 * none when there is no user or the journal cannot be read.
 */
export const getCommodityDeclarations = cache(
  async (): Promise<CommodityDeclarations> => {
    const user = await getOptionalUser();
    if (!user) return NONE;
    try {
      const { fingerprint, layout } =
        await journalRepository.pullAndResolveLayout(user.id);
      const { aliases, journalDefault } = await buildDeclarationsReader(
        getJournalCacheTag(user.id),
        fingerprint
      )(layout);
      return { aliasMap: new Map(aliases), journalDefault };
    } catch {
      return NONE;
    }
  }
);

/**
 * The alias → commodity map (`AUD` → `AU$`). ledger prints a commodity by its
 * own name, never an alias: `aliasMap.get(x) ?? x` gives that name. A name
 * written back into a posting goes through commodityName instead, which keeps
 * the alias of a commodity that needs quoting.
 */
export const getCommodityAliasMap = async (): Promise<Map<string, string>> =>
  (await getCommodityDeclarations()).aliasMap;
