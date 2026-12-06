import path from 'path';
import 'server-only';
import { parseAliasMap } from './definitions';
import type { CommodityPriceRow } from './formatter';
import { parseLegacyPriceDb } from './migration';
import { normalizeCommoditySymbol } from './symbols';
import { DEFINITIONS_NAME } from '@/lib/journal/layout';
import { resolveIncludes } from '@/lib/journal/loader';
import type {
  JournalLayout,
  JournalRepository,
} from '@/lib/journal/repository';

/**
 * Alias→canonical-commodity map for the whole journal (empty when it declares
 * none). ledger honors `commodity`/`alias` blocks wherever they appear — a
 * common layout declares `commodity $` / `alias USD` directly in the main
 * journal, never in `definitions.ledger` — so consulting only the relocated
 * definitions file would miss them and let a generated `P … USD` collide with
 * the journal's `alias USD` (the pool.cc assertion this canonicalization
 * exists to prevent). We therefore parse every file ledger loads: the owner's
 * `price-db.ledger` and every file reachable from the main journal via its
 * `include` directives.
 *
 * `definitions.ledger` is read explicitly as well so the map still resolves if
 * include-resolution fails (an include cycle or a missing include, which would
 * make ledger itself fail to parse anyway). Later files win on a duplicate
 * alias, but a genuine duplicate `alias` would abort ledger regardless.
 */
export const readCommodityAliasMap = async (
  journalRepo: JournalRepository,
  layout: JournalLayout
): Promise<Map<string, string>> => {
  const definitionsPath = path.join(layout.dir, DEFINITIONS_NAME);
  const files = [layout.userPriceDbPath, definitionsPath];
  try {
    files.push(...(await resolveIncludes(layout.mainPath)));
  } catch {
    // Include cycle or missing include — ledger would fail to parse too. Fall
    // back to the declarations collected above.
  }

  const map = new Map<string, string>();
  const read = new Set<string>();
  for (const file of files) {
    if (!file || read.has(path.resolve(file))) continue;
    read.add(path.resolve(file));
    const text = await journalRepo.readFile(file).catch(() => '');
    for (const [alias, commodity] of parseAliasMap(text)) {
      map.set(alias, commodity);
    }
  }
  return map;
};

/**
 * Fetched rows the owner's `price-db.ledger` overrides: a row whose commodity
 * pair (in either direction) the owner's file prices on the same day.
 *
 * ledger reads the owner's file before the generated one, and on a
 * same-instant clash the file read later wins; a fetched crypto row also
 * carries its fetch time, which beats the owner's date-only (midnight) line.
 * Leaving the clashing fetched row out makes the owner's price the one ledger
 * values with. A pair priced on another path (`KIRT → $` against the fetched
 * `USDT → KIRT` leg) needs nothing: ledger prefers the direct price.
 */
export const dropOwnerOverridden = async (
  journalRepo: JournalRepository,
  layout: JournalLayout,
  canonical: (symbol: string) => string,
  rows: CommodityPriceRow[]
): Promise<CommodityPriceRow[]> => {
  if (!layout.userPriceDbPath) return rows;
  const text = await journalRepo
    .readFile(layout.userPriceDbPath)
    .catch(() => '');
  // Compare case-blind, `$` as `USD`: stored rows are upper-cased while the
  // owner's file keeps the journal's spelling.
  const name = (symbol: string) =>
    normalizeCommoditySymbol(canonical(symbol)) ?? canonical(symbol);
  const key = (a: string, b: string, date: string) =>
    `${name(a)}|${name(b)}|${date}`;
  const owned = new Set<string>();
  for (const price of parseLegacyPriceDb(text)) {
    owned.add(key(price.symbol, price.quote, price.fetchedDate));
    owned.add(key(price.quote, price.symbol, price.fetchedDate));
  }
  return rows.filter(
    (row) => !owned.has(key(row.symbol, row.quote, row.fetchedDate))
  );
};
