import 'server-only';
import { classifyCommodity } from './classify';
import { getCoinSymbolMap } from './coingecko/coinCache';
import type { CommodityMappingRepository } from './mappingRepository';
import type { FetchPlan } from './provider';
import type { CommodityMapping } from '@/db/schema';

/**
 * Ensure every in-use symbol has a mapping row. Symbols with no row are
 * auto-classified and persisted as source='auto'. Existing rows (auto or
 * user) are left untouched so a user override is never clobbered.
 */
const ensureMappings = async (
  mappingRepo: CommodityMappingRepository,
  userId: string,
  symbols: string[]
): Promise<Map<string, CommodityMapping>> => {
  const existing = await mappingRepo.mapForUser(userId);
  const missing = symbols.filter((s) => !existing.has(s));
  if (missing.length === 0) return existing;
  const coinMap = await getCoinSymbolMap();
  const rows = missing.map((symbol) => {
    const { kind, providerId } = classifyCommodity(symbol, coinMap);
    return { userId, symbol, kind, providerId, source: 'auto' as const };
  });
  await mappingRepo.upsertMany(rows);
  return mappingRepo.mapForUser(userId);
};

/**
 * Map one user's symbols and add what the provider can price to `into`.
 * `seen` dedupes across users, so a symbol two users hold is fetched once.
 * A manual-kind symbol is skipped: the user supplies its price.
 */
export const addUserToPlan = async (
  mappingRepo: CommodityMappingRepository,
  userId: string,
  symbols: string[],
  into: FetchPlan,
  seen = new Set<string>()
): Promise<void> => {
  const mappings = await ensureMappings(mappingRepo, userId, symbols);
  for (const symbol of symbols) {
    const m = mappings.get(symbol);
    if (!m?.providerId || m.kind === 'manual') continue;
    const key = `${m.kind}:${m.symbol}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (m.kind === 'crypto') {
      into.crypto.push({ symbol: m.symbol, id: m.providerId });
    } else if (m.kind === 'fiat') {
      into.fiat.push({ symbol: m.symbol, code: m.providerId });
    }
  }
};
