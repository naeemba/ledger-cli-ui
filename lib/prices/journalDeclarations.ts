import { execFile } from 'child_process';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import 'server-only';
import { parseAliasMap } from './definitions';
import { hasGeneratedBanner, type CommodityPriceRow } from './formatter';
import { parseCommodityBlocks } from '@/lib/commodities/blocks';
import { assertJournalConfined } from '@/lib/journal/confinement';
import { DEFINITIONS_NAME, PRICE_DB_NAME } from '@/lib/journal/layout';
import { resolveIncludes } from '@/lib/journal/loader';
import type {
  JournalLayout,
  JournalRepository,
} from '@/lib/journal/repository';
import { createLogger } from '@/lib/log';
import { safeErrorFields } from '@/lib/log/safeError';
import { hermeticLedgerInvocation } from '@/utils/hermeticLedger';

const execFilePromise = promisify(execFile);
const log = createLogger('prices');
// An owner file of imported daily history prints one ~20-byte line per `P`
// line; Node's 1 MiB default would cut it off at about 50k of them.
const MAX_PROBE_OUTPUT_BYTES = 64 * 1024 * 1024;

export type CommodityDeclarations = {
  aliasMap: Map<string, string>;
  /** The commodity a block marks `default` (as written, maybe an alias). */
  journalDefault: string | null;
  /**
   * Commodities a block marks `nomarket` (as written, maybe an alias), with the
   * file that block is in, relative to the journal directory.
   */
  nomarket: { symbol: string; file: string }[];
};

/**
 * Alias→canonical-commodity map (empty when the journal declares none) and the
 * commodity marked `default` (null when none is), for the whole journal.
 * ledger honors `commodity`/`alias` blocks wherever they appear — a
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
 * alias, but a genuine duplicate `alias` would abort ledger regardless; the
 * first `default` found wins.
 */
export const readCommodityDeclarations = async (
  journalRepo: JournalRepository,
  layout: JournalLayout
): Promise<CommodityDeclarations> => {
  const definitionsPath = path.join(layout.dir, DEFINITIONS_NAME);
  const files = [layout.userPriceDbPath, definitionsPath];
  try {
    files.push(...(await resolveIncludes(layout.mainPath)));
  } catch {
    // Include cycle or missing include — ledger would fail to parse too. Fall
    // back to the declarations collected above.
  }

  const map = new Map<string, string>();
  let journalDefault: string | null = null;
  const nomarket: CommodityDeclarations['nomarket'] = [];
  const read = new Set<string>();
  for (const file of files) {
    if (!file || read.has(path.resolve(file))) continue;
    read.add(path.resolve(file));
    const text = await journalRepo.readFile(file).catch(() => '');
    for (const [alias, commodity] of parseAliasMap(text)) {
      map.set(alias, commodity);
    }
    const blocks = parseCommodityBlocks(text);
    journalDefault ??= blocks.find((block) => block.isDefault)?.symbol ?? null;
    for (const block of blocks) {
      if (block.nomarket) {
        nomarket.push({
          symbol: block.symbol,
          file: path.relative(layout.dir, file),
        });
      }
    }
  }
  return { aliasMap: map, journalDefault, nomarket };
};

export const readCommodityAliasMap = async (
  journalRepo: JournalRepository,
  layout: JournalLayout
): Promise<Map<string, string>> =>
  (await readCommodityDeclarations(journalRepo, layout)).aliasMap;

// One `prices` row per owner `P` line: date, priced commodity, its quote.
const OWNER_PRICES_FORMAT =
  "%(format_date(date,'%Y-%m-%d'))|%(display_account)|%(commodity(scrub(display_amount)))\n";

const unquote = (name: string) => name.trim().replace(/^"(.*)"$/, '$1');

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
 *
 * The owner's file is read whether it goes to ledger as its own `--file` or
 * through the journal's `include`. ledger lists its `P` lines, so every amount
 * format it accepts (`$80,000`, `80,000.00 USD`) is matched. `ledger prices`
 * skips a commodity no posting names, so a probe journal posts each symbol.
 */
export const dropOwnerOverridden = async (
  journalRepo: JournalRepository,
  layout: JournalLayout,
  // The commodity a name stands for, as writeUserPriceDb matches rows.
  name: (symbol: string) => string,
  rows: CommodityPriceRow[]
): Promise<CommodityPriceRow[]> => {
  const ownerPath = path.join(layout.dir, PRICE_DB_NAME);
  const text = await journalRepo.readFile(ownerPath).catch(() => null);
  if (text === null || hasGeneratedBanner(text)) return rows;
  const symbols = [
    ...new Set(rows.flatMap((row) => [row.symbol, row.quote])),
  ].filter((symbol) => !/["\n\r]/.test(symbol));
  if (symbols.length === 0) return rows;

  const probe = `2000-01-01 * probe\n${symbols
    .map((symbol) => `  Probe    1 "${symbol}"\n  Offset    -1 "${symbol}"\n`)
    .join('')}`;
  const probePath = path.join(
    os.tmpdir(),
    `ledger-owner-prices-${randomUUID()}.ledger`
  );
  let stdout: string;
  try {
    await fs.writeFile(probePath, probe, 'utf-8');
    await assertJournalConfined(ownerPath);
    const { args, env } = hermeticLedgerInvocation(probePath, null, ownerPath);
    ({ stdout } = await execFilePromise(
      'ledger',
      [...args, 'prices', '--prices-format', OWNER_PRICES_FORMAT],
      { env, maxBuffer: MAX_PROBE_OUTPUT_BYTES }
    ));
  } catch (error) {
    // A file ledger cannot read (or the guard refuses) fails the real run too.
    // Anything else means fetched rows now override the owner's prices.
    log.warn(
      safeErrorFields(error),
      'owner price probe failed; fetched prices left unfiltered'
    );
    return rows;
  } finally {
    await fs.rm(probePath, { force: true }).catch(() => {});
  }

  const key = (a: string, b: string, date: string) =>
    `${name(a)}|${name(b)}|${date}`;
  const owned = new Set<string>();
  for (const line of stdout.split('\n')) {
    const [date, symbol, quote] = line.split('|');
    if (!date || !symbol || !quote) continue;
    owned.add(key(unquote(symbol), unquote(quote), date));
    owned.add(key(unquote(quote), unquote(symbol), date));
  }
  return rows.filter(
    (row) => !owned.has(key(row.symbol, row.quote, row.fetchedDate))
  );
};
