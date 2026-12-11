'use server';

import type { MappingRow } from './types';
import { requireUser } from '@/lib/auth/require-user';
import { commodityMappingRepository, priceService } from '@/lib/prices';
import { commodityIdentity } from '@/lib/prices/pricingSymbol';
import { getCommodityAliasMap } from '@/lib/settings/getCommodityDeclarations';

export async function listMappingsAction(): Promise<MappingRow[]> {
  const user = await requireUser();
  const aliasMapLoad = getCommodityAliasMap();
  const [mappings, aliasMap, symbols] = await Promise.all([
    commodityMappingRepository.listForUser(user.id),
    aliasMapLoad,
    aliasMapLoad.then((aliasMap) =>
      priceService.listNormalizedSymbolsForUser(user.id, aliasMap)
    ),
  ]);
  const inUse = new Set(symbols);
  const bySymbol = new Map(
    mappings.map((mapping) => [mapping.symbol, mapping])
  );
  // Union of mapped symbols and in-use symbols so unmapped-in-use rows surface.
  const allSymbols = new Set<string>([...bySymbol.keys(), ...inUse]);
  return [...allSymbols].sort().map((symbol) => {
    const mapping = bySymbol.get(symbol);
    return {
      symbol,
      name: commodityIdentity(symbol, aliasMap),
      kind: mapping?.kind ?? 'unmapped',
      providerId: mapping?.providerId ?? null,
      source: mapping?.source ?? 'none',
      inUse: inUse.has(symbol),
    };
  });
}
