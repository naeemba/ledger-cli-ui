import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import 'server-only';
import {
  PRICES_FORMAT,
  parsePriceHistory,
  type PricePoint,
} from './knownPrices';
import { pricingSymbol } from './pricingSymbol';
import type { CommodityPrice } from '@/db/schema';
import type { JournalRepository } from '@/lib/journal/repository';
import { runLedgerForUser } from '@/utils/runLedgerForUser';

// `date|account|quantity|commodity` per probe posting — used to reconstruct a
// pivot-priced fiat's history by valuing `1 <fiat>` at each pivot date.
const FIAT_HISTORY_FORMAT =
  "%(format_date(date,'%Y-%m-%d'))|%(account)|%(quantity(scrub(display_amount)))|%(commodity(scrub(display_amount)))\n";

// `ledger commodities` surrounds any name that is not a bare alphanumeric run
// with double quotes (e.g. it prints `"1INCH"` for the digit-bearing 1inch
// ticker — such names are only legal quoted in a journal anyway). Recover the
// bare commodity name by stripping one surrounding quote pair, then reject
// anything that still carries a quote or newline, which would let a crafted
// holding break out of a throwaway probe journal. Returns `null` for an unsafe
// name so callers skip it rather than emit an unparseable journal.
export const probeName = (symbol: string): string | null => {
  const stripped =
    symbol.length >= 2 &&
    ((symbol.startsWith('"') && symbol.endsWith('"')) ||
      (symbol.startsWith("'") && symbol.endsWith("'")))
      ? symbol.slice(1, -1)
      : symbol;
  return /["\n\r]/.test(stripped) ? null : stripped;
};

/**
 * `ledger prices` reads a bare argument as a regex over the priced commodity,
 * so `AU$` (the `$` anchors) matches nothing and `$` matches every price. An
 * expression on the `account`, which in this report is the priced commodity as
 * `ledger commodities` prints it, matches the name exactly. Null when the name
 * carries both quote characters and cannot be written as a string literal.
 */
const exactCommodityLimit = (symbol: string): string[] | null => {
  const quote = ["'", '"'].find((character) => !symbol.includes(character));
  return quote ? ['--limit', `account == ${quote}${symbol}${quote}`] : null;
};

type HistoryDeps = {
  journalRepo: JournalRepository;
  /** The pricing base every fetched price is stored in (USD). */
  base: string;
  // Loaders, so a commodity with direct prices (the common case) never pays
  // for the pivot fallback's inputs.
  /** Every stored `USDT → <quote>` pivot leg. */
  pivotLegs: () => Promise<CommodityPrice[]>;
  /** The journal's alias → commodity map (`AUD` → `AU$`). */
  aliasMap: () => Promise<Map<string, string>>;
};

/**
 * History for a fiat priced only through the `USDT → USD` / `USDT → <fiat>`
 * pivot, where `ledger prices <fiat>` is empty. Values `1 <fiat>` at every
 * pivot date via a throwaway probe journal and reads the bridged amount back
 * — so the displayed rate is computed by ledger, never in JS. Returns `[]`
 * when the symbol has no pivot legs (i.e. it simply has no price).
 */
const fiatPivotHistory = async (
  userId: string,
  symbol: string,
  { journalRepo, base, ...load }: HistoryDeps
): Promise<PricePoint[]> => {
  const name = probeName(symbol);
  if (name === null) return [];
  const [pivotLegs, aliasMap] = await Promise.all([
    load.pivotLegs(),
    load.aliasMap(),
  ]);

  // Legs are stored under the provider's symbol, which may be the journal's
  // alias: `commodity AU$` / `alias AUD` holds AU$ and is priced by a
  // `USDT → AUD` leg. pricingSymbol maps both names to AUD.
  const target = pricingSymbol(name, aliasMap);
  if (target === null) return [];
  const legs = pivotLegs.filter(
    (row) => pricingSymbol(row.quote, aliasMap) === target
  );
  if (legs.length === 0) return [];

  const dates = [...new Set(legs.map((row) => row.fetchedDate))].sort();
  // Distinct account per date so ledger reports one row per point; the bare
  // `1 "<fiat>"` is always double-quoted (legal for every commodity name).
  const journal = dates
    .map(
      (date, index) =>
        `${date} * probe\n  Probe:c${index}    1 "${name}"\n  Offset:c${index}   -1 "${name}"\n`
    )
    .join('\n');

  const probePath = path.join(
    os.tmpdir(),
    `ledger-fiat-${randomUUID()}.ledger`
  );
  try {
    await fs.writeFile(probePath, journal, 'utf-8');
    const stdout = await runLedgerForUser(
      userId,
      [
        '--file',
        probePath,
        'reg',
        '^Probe:c',
        '--sort',
        'date',
        '-X',
        base,
        '--format',
        FIAT_HISTORY_FORMAT,
      ],
      journalRepo
    );
    const points: PricePoint[] = [];
    for (const line of stdout.split('\n')) {
      const [date, account, quantity, commodity] = line.split('|');
      // Skip ledger's `<Revalued>` / `<Adjustment>` mark-to-market rows.
      if (!account?.startsWith('Probe:c')) continue;
      const price = Number((quantity ?? '').replace(/,/g, ''));
      if (!date || !Number.isFinite(price)) continue;
      points.push({ date, price, quote: commodity?.trim() || base });
    }
    return points;
  } catch {
    return [];
  } finally {
    await fs.rm(probePath, { force: true }).catch(() => {});
  }
};

/**
 * Full known price history for one held commodity (named as `ledger
 * commodities` prints it), ascending by date.
 */
export const readPriceHistory = async (
  userId: string,
  symbol: string,
  deps: HistoryDeps
): Promise<PricePoint[]> => {
  if (!symbol.trim() || /[\n\r]/.test(symbol)) return [];
  const limit = exactCommodityLimit(symbol);
  if (limit === null) return [];
  let stdout: string;
  try {
    stdout = await runLedgerForUser(
      userId,
      ['prices', '--prices-format', PRICES_FORMAT, ...limit],
      deps.journalRepo
    );
  } catch {
    return [];
  }
  const direct = parsePriceHistory(stdout);
  // `ledger prices` only reports direct `P <symbol> …` rows; it does not
  // bridge. A fiat priced solely by the Tether pivot has no direct row, so
  // reconstruct its history by valuing `1 <fiat>` at each pivot date (ledger
  // still does every conversion — see fiatPivotHistory).
  if (direct.length > 0) return direct;
  return fiatPivotHistory(userId, symbol, deps);
};
