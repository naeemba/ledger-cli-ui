import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import 'server-only';
import {
  getBridgeViability,
  recordBridgeAborts,
  recordBridgeViable,
} from './bridgeViability';
import { parseAliasMap } from './definitions';
import { addUserToPlan } from './fetchPlan';
import { paddedPriceText, renderPriceDb } from './formatter';
import type { CommodityPriceRow } from './formatter';
import {
  BALANCE_BASE_FORMAT,
  PRICES_FORMAT,
  STALE_THRESHOLD_DAYS,
  ageInDays,
  deriveSource,
  latestGenuinePrice,
  parseBaseBalance,
  parsePriceHistory,
  priceKey,
  type KnownPrice,
  type PricePoint,
} from './knownPrices';
import { withPriceLock } from './lock';
import type { ManualPriceRepository } from './manualRepository';
import { buildPricedAt, type ManualPriceDraft } from './manualSchema';
import type { CommodityMappingRepository } from './mappingRepository';
import { migrateLegacyPriceFiles } from './migration';
import {
  fetchPricesUsd,
  PIVOT_SYMBOL,
  type FetchPlan,
  type PriceQuote,
} from './provider';
import {
  type CommodityPriceRepository,
  type PriceFetchRunRepository,
} from './repository';
import { storePriceDb } from './storePriceDb';
import { normalizeCommoditySymbol } from './symbols';
import type { CommodityPrice, ManualPrice } from '@/db/schema';
import { LockedError } from '@/lib/crypto/sessionKeys';
import type { DbInstance } from '@/lib/db/connection';
import { env } from '@/lib/env';
import {
  DEFINITIONS_NAME,
  GENERATED_PRICE_DB_NAME,
} from '@/lib/journal/layout';
import { resolveIncludes } from '@/lib/journal/loader';
import type {
  JournalLayout,
  JournalRepository,
} from '@/lib/journal/repository';
import { verifyJournalParseable } from '@/lib/journal/verify';
import { createLogger } from '@/lib/log';
import type { UserSettingRepository } from '@/lib/settings/repository';
import { pullLocked } from '@/lib/storage';
import { mapWithConcurrency } from '@/utils/mapWithConcurrency';
import { runLedgerForUser } from '@/utils/runLedgerForUser';
import { user as userTable } from '@naeemba/next-starter/schema';

const log = createLogger('prices');

// listKnownPrices shells out to `ledger prices` once per held commodity. Cap the
// fan-out so a user holding many commodities cannot spawn an unbounded number of
// subprocesses at once.
const PRICE_HISTORY_CONCURRENCY = 8;

// Minimum decimal places for rendered pivot legs and manual rates. Ledger
// inherits an input price's decimal count when it inverts a P line (a pivot leg
// valuing a fiat, or a flipped manual rate), so padding to this many places
// keeps the derived rate accurate.
const MIN_PRICE_DECIMALS = 12;

// `date|account|quantity|commodity` per probe posting — used to reconstruct a
// pivot-priced fiat's history by valuing `1 <fiat>` at each pivot date.
const FIAT_HISTORY_FORMAT =
  "%(format_date(date,'%Y-%m-%d'))|%(account)|%(quantity(scrub(display_amount)))|%(commodity(scrub(display_amount)))\n";

export type RefreshResult =
  | { status: 'success'; fetched: number }
  | { status: 'partial'; fetched: number; failed: string[] }
  | { status: 'failed'; message: string };

/**
 * Outcome of a manual-price mutation. Shared between the service and the
 * server actions so the success/error shape can't drift between the two.
 */
export type ManualPriceResult = { ok: true } | { ok: false; formError: string };

const sanitize = (msg: string): string =>
  msg.replace(/\/[^\s]+/g, '<path>').slice(0, 500);

const utcDate = (d: Date): string => {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// `ledger commodities` surrounds any name that is not a bare alphanumeric run
// with double quotes (e.g. it prints `"1INCH"` for the digit-bearing 1inch
// ticker — such names are only legal quoted in a journal anyway). Recover the
// bare commodity name by stripping one surrounding quote pair, then reject
// anything that still carries a quote or newline, which would let a crafted
// holding break out of a throwaway probe journal. Returns `null` for an unsafe
// name so callers skip it rather than emit an unparseable journal.
const probeName = (symbol: string): string | null => {
  const stripped =
    symbol.length >= 2 &&
    ((symbol.startsWith('"') && symbol.endsWith('"')) ||
      (symbol.startsWith("'") && symbol.endsWith("'")))
      ? symbol.slice(1, -1)
      : symbol;
  return /["\n\r]/.test(stripped) ? null : stripped;
};

type Deps = {
  db: DbInstance;
  commodityRepo: CommodityPriceRepository;
  runRepo: PriceFetchRunRepository;
  journalRepo: JournalRepository;
  manualRepo: ManualPriceRepository;
  mappingRepo: CommodityMappingRepository;
  settingRepo: UserSettingRepository;
};

export class PriceService {
  constructor(private readonly deps: Deps) {}

  async refreshAll(): Promise<RefreshResult> {
    return withPriceLock(() => this.runOnce());
  }

  async getLastRun() {
    return this.deps.runRepo.latest();
  }

  regenerateUserPriceDb(
    userId: string,
    displayCurrency?: string
  ): Promise<void> {
    return storePriceDb(userId, () =>
      this.writeUserPriceDb(userId, displayCurrency)
    );
  }

  private async writeUserPriceDb(
    userId: string,
    displayCurrency?: string
  ): Promise<void> {
    const layout = await this.deps.journalRepo.ensureLayout(userId);
    const base = await this.resolveBaseCurrency(userId);
    const all = await this.deps.commodityRepo.listForQuote(base);

    // Canonicalize every price symbol/quote through the aliases the journal
    // declares. ledger auto-creates a commodity from a `P` line's symbol/quote,
    // so a price that names an alias — quote `USD` when the journal declares
    // `commodity $ / alias USD`, or symbol `BTC` aliased to `BITCOIN` — collides
    // with the `alias` directive and aborts every read (pool.cc assertion). We
    // canonicalize at render, not at insert, so the base-currency quote stays
    // intact for listForQuote's filter above and cron-fetched rows are covered
    // too. See parseAliasMap and lib/journal/verify.ts.
    const aliasMap = await this.readCommodityAliasMap(layout);
    const canonical = (symbol: string): string =>
      aliasMap.get(symbol) ?? symbol;

    const userSymbols = new Set(
      await this.pricedSymbols(userId, displayCurrency)
    );
    // Match on the canonical symbol: a stored alias-symbol row still belongs to
    // a journal that only ever names the canonical commodity. Normalize the
    // canonical name before the membership test — `userSymbols` is upper-cased
    // (pricedSymbols), while canonical() preserves the journal's
    // raw case, so a lower/mixed-case declaration (`commodity Bitcoin` / `alias
    // BTC`) would otherwise never match and drop the row silently.
    const canonicalSymbolOf = (symbol: string): string | null =>
      normalizeCommoditySymbol(canonical(symbol));
    const fetched = all.filter((r) => {
      const canonicalSymbol = canonicalSymbolOf(r.symbol);
      return canonicalSymbol !== null && userSymbols.has(canonicalSymbol);
    });

    // Fiat has no direct `<fiat> → USD` row; it is priced by the Tether pivot.
    // Include the `USDT → USD` anchor plus a `USDT → <fiat>` leg for every
    // priced fiat (held or display currency) so ledger can bridge
    // `<fiat> → USDT → USD`, and `-X <display fiat>` back out of USD. These
    // rows are kept regardless of whether USDT itself is a held commodity (it
    // usually is not), so the userSymbols filter above cannot be reused here.
    const normalizedBase = normalizeCommoditySymbol(base) ?? base;
    const pivotAll = await this.deps.commodityRepo.listBySymbol(PIVOT_SYMBOL);
    const isBaseQuote = (quote: string): boolean =>
      canonicalSymbolOf(quote) === normalizedBase;
    const heldFiatLegs = pivotAll.filter((r) => {
      if (isBaseQuote(r.quote)) return false;
      const canonicalQuote = canonicalSymbolOf(r.quote);
      return canonicalQuote !== null && userSymbols.has(canonicalQuote);
    });
    // Render pivot legs with padded precision so ledger's inversion of the
    // `USDT → <fiat>` leg keeps enough decimals (see CommodityPriceRow.priceText),
    // and date them at UTC midnight of their fetch day. The fiat-history probe
    // dates its `1 <fiat>` postings at 00:00:00; a wall-clock time on the P
    // directive would sort *after* the same-day posting and never apply.
    const withPrecision = (r: CommodityPriceRow): CommodityPriceRow => ({
      ...r,
      priceText: paddedPriceText(r.price, MIN_PRICE_DECIMALS),
      fetchedAt: new Date(`${r.fetchedDate}T00:00:00.000Z`),
    });
    const pivotRows =
      heldFiatLegs.length > 0
        ? [
            ...pivotAll.filter((r) => isBaseQuote(r.quote)),
            ...heldFiatLegs,
          ].map(withPrecision)
        : [];

    const manual = await this.deps.manualRepo.listForUser(userId);
    const manualRows: CommodityPriceRow[] = manual.map((m) => ({
      symbol: m.symbol,
      quote: m.quote,
      price: m.price,
      // Padded like the pivot legs: a flipped rate saved as `USDT 301644 KIRT`
      // would otherwise make ledger value 1 KIRT at 0 USDT.
      priceText: paddedPriceText(m.price, MIN_PRICE_DECIMALS),
      fetchedAt: m.pricedAt,
      fetchedDate: utcDate(m.pricedAt),
    }));
    // Concatenate fetched+pivot first, then stable-sort by instant: equal
    // timestamps keep fetched before manual, so a manual override ends up later
    // in the file and wins. Dedupe by (symbol|quote|fetchedDate) so a held-USDT
    // anchor row is not emitted twice (once via `fetched`, once via `pivotRows`).
    const deduped = [
      ...new Map(
        [...fetched, ...pivotRows].map((r) => [
          `${r.symbol}|${r.quote}|${r.fetchedDate}`,
          r,
        ])
      ).values(),
    ];
    const merged = [...deduped, ...manualRows].sort(
      (a, b) => a.fetchedAt.getTime() - b.fetchedAt.getTime()
    );
    const canonicalized = merged.map((r) => ({
      ...r,
      symbol: canonical(r.symbol),
      quote: canonical(r.quote),
    }));
    const body = renderPriceDb(canonicalized);
    const target = path.join(layout.dir, GENERATED_PRICE_DB_NAME);
    await this.deps.journalRepo.writeFileAtomic(target, body);
  }

  /**
   * Alias→canonical-commodity map for the whole journal (empty when it declares
   * none). ledger honors `commodity`/`alias` blocks wherever they appear — a
   * common layout declares `commodity $` / `alias USD` directly in the main
   * journal, never in `definitions.ledger` — so consulting only the relocated
   * definitions file would miss them and let a generated `P … USD` collide with
   * the journal's `alias USD` (the pool.cc assertion this canonicalization
   * exists to prevent). We therefore parse every file reachable from the main
   * journal via its `include` directives, the same set ledger loads.
   *
   * `definitions.ledger` is read explicitly as well so the map still resolves if
   * include-resolution fails (an include cycle or a missing include, which would
   * make ledger itself fail to parse anyway). Later files win on a duplicate
   * alias, but a genuine duplicate `alias` would abort ledger regardless.
   */
  private async readCommodityAliasMap(
    layout: JournalLayout
  ): Promise<Map<string, string>> {
    const defsPath = path.join(layout.dir, DEFINITIONS_NAME);
    const files = [defsPath];
    try {
      for (const file of await resolveIncludes(layout.mainPath)) {
        // definitions.ledger is already first in the list; skip the duplicate.
        if (path.resolve(file) !== path.resolve(defsPath)) files.push(file);
      }
    } catch {
      // Include cycle or missing include — ledger would fail to parse too. Fall
      // back to the definitions.ledger declarations collected above.
    }

    const map = new Map<string, string>();
    for (const file of files) {
      const text = await this.deps.journalRepo.readFile(file).catch(() => '');
      if (!text) continue;
      for (const [alias, commodity] of parseAliasMap(text)) {
        map.set(alias, commodity);
      }
    }
    return map;
  }

  async addManualPrices(
    userId: string,
    draft: ManualPriceDraft
  ): Promise<ManualPriceResult> {
    const quote = normalizeCommoditySymbol(draft.quote);
    if (!quote) return { ok: false, formError: 'Invalid quote currency' };
    const pricedAt = buildPricedAt(draft);
    if (!pricedAt) return { ok: false, formError: 'Invalid date or time' };

    const byKey = new Map<
      string,
      {
        userId: string;
        symbol: string;
        quote: string;
        price: number;
        pricedAt: Date;
      }
    >();
    for (const row of draft.rows) {
      const symbol = normalizeCommoditySymbol(row.symbol);
      if (!symbol) {
        return { ok: false, formError: `Invalid commodity: ${row.symbol}` };
      }
      if (symbol === quote) {
        return { ok: false, formError: `Cannot price ${symbol} in itself` };
      }
      // Flipped ("1 USDT = 301.644 KIRT"): store the rate the way it was typed,
      // so the P line reads `USDT 301.644 KIRT` and ledger does the inverting.
      const priced = draft.inverted
        ? { symbol: quote, quote: symbol }
        : { symbol, quote };
      byKey.set(symbol, {
        userId,
        ...priced,
        price: row.price,
        pricedAt,
      });
    }

    await this.deps.manualRepo.upsertMany([...byKey.values()]);
    await this.regenerateUserPriceDb(userId);
    return { ok: true };
  }

  async listManualPrices(userId: string): Promise<ManualPrice[]> {
    return this.deps.manualRepo.listForUser(userId);
  }

  /** Returns true when a row owned by the user was actually removed. */
  async deleteManualPrice(userId: string, id: number): Promise<boolean> {
    const removed = await this.deps.manualRepo.deleteForUser(userId, id);
    if (removed) await this.regenerateUserPriceDb(userId);
    return removed;
  }

  private async runOnce(): Promise<RefreshResult> {
    const startedAt = new Date();
    // Tombstone the run as 'failed' up front so a hard process termination
    // (SIGKILL, OOM, host restart) between insert and final update leaves an
    // honest record instead of a phantom successful row.
    const run = await this.deps.runRepo.insert({
      startedAt,
      status: 'failed',
    });

    try {
      const users = await this.listUsers();
      await migrateLegacyPriceFiles(
        this.deps.journalRepo,
        this.deps.commodityRepo,
        users
      );

      const plan: FetchPlan = { crypto: [], fiat: [] };
      const seen = new Set<string>();
      for (const userId of users) {
        // The job reads the journal from local disk, which is an empty stub
        // after a redeploy until something pulls it. Pull it first; a locked
        // encrypted journal refuses, and its mapping rows stand in for it.
        await pullLocked(userId).catch((error: unknown) => {
          if (!(error instanceof LockedError)) {
            log.warn({ err: error }, 'journal pull before pricing failed');
          }
        });
        const symbols = await this.pricedSymbols(userId);
        await addUserToPlan(this.deps.mappingRepo, userId, symbols, plan, seen);
      }

      const result = await fetchPricesUsd(plan);
      await this.storeQuotes(result.quotes);

      for (const userId of users) {
        await this.regenerateUserPriceDb(userId);
      }

      const failedSymbols = result.failed.map((p) => p.symbol);
      const status = result.failed.length === 0 ? 'success' : 'partial';
      await this.deps.runRepo.update(run.id, {
        completedAt: new Date(),
        status,
        symbolsFetched: result.quotes.length,
        symbolsFailed: result.failed.length,
        errorMessage:
          failedSymbols.length > 0 ? failedSymbols.join(', ') : null,
      });

      if (status === 'partial') {
        return {
          status: 'partial',
          fetched: result.quotes.length,
          failed: failedSymbols,
        };
      }
      return { status: 'success', fetched: result.quotes.length };
    } catch (err) {
      const message = sanitize(
        err instanceof Error ? err.message : String(err)
      );
      log.error({ err }, 'refresh failed');
      await this.deps.runRepo.update(run.id, {
        completedAt: new Date(),
        status: 'failed',
        errorMessage: message,
      });
      return { status: 'failed', message };
    }
  }

  /**
   * Fetch one user's prices now instead of at the next daily run, then rebuild
   * their price file: after an import (new commodities) and when the display
   * currency changes. `displayCurrency` names a session-only choice the
   * settings row does not hold. Never throws: a failed fetch is logged and
   * the rebuild still runs from the prices already stored; a failed rebuild is
   * logged too, since the caller's own change (an import, a setting) worked.
   */
  async refreshUser(userId: string, displayCurrency?: string): Promise<void> {
    try {
      const symbols = await this.pricedSymbols(userId, displayCurrency);
      const plan: FetchPlan = { crypto: [], fiat: [] };
      await addUserToPlan(this.deps.mappingRepo, userId, symbols, plan);
      await this.storeQuotes((await fetchPricesUsd(plan)).quotes);
    } catch (error) {
      log.warn({ err: error }, 'per-user price fetch failed');
    }
    await this.rebuildQuietly(userId, displayCurrency);
  }

  /**
   * Price a display currency the user just picked. USD is the pricing base;
   * any other currency skips the provider only when both hold: this user has
   * a mapping row for it (what puts its leg in this user's price file and
   * keeps it there through the daily run) and a fetched leg is stored (what
   * shows the first fetch landed). The row alone is not enough, since
   * `refreshUser` writes it before it fetches and a failed fetch leaves a row
   * with no price. The stored leg alone is not enough either: prices are
   * shared across users, so another user's leg never reaches this user's file
   * without this user's own row and a rebuild. The skip path still rebuilds
   * (no provider call): a leg another user stored after this user's own fetch
   * failed only reaches this user's file through a rebuild.
   */
  async priceDisplayCurrency(userId: string, currency: string): Promise<void> {
    const symbol = normalizeCommoditySymbol(currency);
    if (!symbol || symbol === 'USD') return;
    const mappings = await this.deps.mappingRepo.mapForUser(userId);
    if (mappings.has(symbol) && (await this.hasStoredLeg(symbol))) {
      await this.rebuildQuietly(userId, currency);
      return;
    }
    await this.refreshUser(userId, currency);
  }

  /** Rebuild a user's price file, logging rather than throwing on failure. */
  private async rebuildQuietly(
    userId: string,
    displayCurrency?: string
  ): Promise<void> {
    await this.regenerateUserPriceDb(userId, displayCurrency).catch(
      (error: unknown) => {
        log.error({ err: error }, 'per-user price database rebuild failed');
      }
    );
  }

  /** A fetched price for `symbol`: a `USDT → <fiat>` pivot leg or a crypto's own row. */
  private async hasStoredLeg(symbol: string): Promise<boolean> {
    const [quotedIn, own] = await Promise.all([
      this.deps.commodityRepo.listForQuote(symbol),
      this.deps.commodityRepo.listBySymbol(symbol),
    ]);
    return (
      own.length > 0 || quotedIn.some((row) => row.symbol === PIVOT_SYMBOL)
    );
  }

  private async storeQuotes(quotes: PriceQuote[]): Promise<void> {
    await this.deps.commodityRepo.insert(
      quotes.map((quote) => ({
        symbol: quote.symbol,
        quote: quote.quote,
        price: quote.price,
        fetchedAt: quote.fetchedAt,
        fetchedDate: utcDate(quote.fetchedAt),
      }))
    );
  }

  /**
   * Every symbol priced for a user, normalized, USD (the pricing base) left
   * out: what the journal holds, the display currency (saved setting, else
   * the default, plus an optional session one), and every symbol the user
   * already has a mapping row for. The rows are the durable record: they
   * outlive a journal the job cannot read (a stub on a fresh disk, a locked
   * encrypted one), and a session-only display currency is kept nowhere else.
   * A display currency counts like a held fiat, so its `USDT → <fiat>` leg is
   * fetched and written and `-X <it>` has a path out of USD.
   */
  private async pricedSymbols(
    userId: string,
    displayCurrency?: string
  ): Promise<string[]> {
    const [held, mappings, setting] = await Promise.all([
      this.listNormalizedSymbolsForUser(userId),
      this.deps.mappingRepo.mapForUser(userId),
      this.deps.settingRepo.get(userId),
    ]);
    const display = [
      setting?.baseCurrency ?? env.DEFAULT_CURRENCY,
      displayCurrency,
    ].map((currency) => (currency ? normalizeCommoditySymbol(currency) : null));
    const symbols = new Set(
      [...held, ...mappings.keys(), ...display].filter(
        (symbol): symbol is string => symbol !== null && symbol !== 'USD'
      )
    );
    return [...symbols];
  }

  private async listUsers(): Promise<string[]> {
    const rows = await this.deps.db
      .select({ id: userTable.id })
      .from(userTable);
    return rows.map((r) => r.id);
  }

  // Pricing base is USD: CoinGecko cannot quote USDT, so all fetched prices are
  // stored in USD and journals value with `-X USD`. Kept as a method so callers
  // (price-DB regeneration, prices UI) share one source of truth.
  async resolveBaseCurrency(_userId: string): Promise<string> {
    return 'USD';
  }

  /** Raw commodity symbols the user holds, as `ledger commodities` prints them. */
  async listHeldCommodities(userId: string): Promise<string[]> {
    let stdout: string;
    try {
      stdout = await runLedgerForUser(
        userId,
        ['commodities'],
        this.deps.journalRepo,
        {
          includePriceDb: false,
        }
      );
    } catch {
      return [];
    }
    return stdout
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  /**
   * Full known price history for one commodity, ascending by date.
   *
   * Side effect: when no price-db.ledger exists yet this method creates an
   * empty one so that `ledger prices` can surface P directives. The file is
   * created with an exclusive open (`wx`) so a concurrent regeneration is never
   * clobbered.
   */
  async listPriceHistory(
    userId: string,
    symbol: string,
    // Optional: the caller (listKnownPrices) already fetched every USDT pivot
    // leg once for its whole fan-out. Thread it in so each held pivot-priced
    // fiat doesn't re-run the same full-table listBySymbol(PIVOT_SYMBOL) query.
    pivotLegs?: CommodityPrice[]
  ): Promise<PricePoint[]> {
    if (!symbol.trim() || /[\n\r]/.test(symbol)) return [];
    let stdout: string;
    try {
      // ledger prices only surfaces P directives when --price-db is present,
      // even if the file is empty. Ensure one exists before shelling out.
      const layout = await this.deps.journalRepo.ensureLayout(userId);
      if (!layout.priceDbPath) {
        await fs
          .writeFile(path.join(layout.dir, GENERATED_PRICE_DB_NAME), '', {
            encoding: 'utf-8',
            flag: 'wx',
          })
          .catch((error: NodeJS.ErrnoException) => {
            if (error.code !== 'EEXIST') throw error;
            // File already exists (a prior call or a concurrent regeneration created
            // it). Either way --price-db will be passed by runLedgerForUser.
          });
      }
      stdout = await runLedgerForUser(
        userId,
        ['prices', '--prices-format', PRICES_FORMAT, '--', symbol],
        this.deps.journalRepo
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
    return this.fiatPivotHistory(userId, symbol, pivotLegs);
  }

  /**
   * History for a fiat priced only through the `USDT → USD` / `USDT → <fiat>`
   * pivot, where `ledger prices <fiat>` is empty. Values `1 <fiat>` at every
   * pivot date via a throwaway probe journal and reads the bridged amount back
   * — so the displayed rate is computed by ledger, never in JS. Returns `[]`
   * when the symbol has no pivot legs (i.e. it simply has no price).
   */
  private async fiatPivotHistory(
    userId: string,
    symbol: string,
    pivotLegs?: CommodityPrice[]
  ): Promise<PricePoint[]> {
    // Strip any surrounding quote pair `ledger commodities` adds and reject an
    // unsafe name, exactly as the sibling probe builder in listKnownPricesInBase
    // does — otherwise an already-quoted held symbol would emit `1 ""FOO""` and
    // the probe journal would fail to parse (swallowed as an empty history).
    const name = probeName(symbol);
    if (name === null) return [];

    const target = normalizeCommoditySymbol(name) ?? name;
    const allLegs =
      pivotLegs ?? (await this.deps.commodityRepo.listBySymbol(PIVOT_SYMBOL));
    const legs = allLegs.filter(
      (r) => (normalizeCommoditySymbol(r.quote) ?? r.quote) === target
    );
    if (legs.length === 0) return [];

    const base = await this.resolveBaseCurrency(userId);
    const dates = [...new Set(legs.map((r) => r.fetchedDate))].sort();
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
        this.deps.journalRepo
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
  }

  async listNormalizedSymbolsForUser(userId: string): Promise<string[]> {
    let stdout: string;
    try {
      stdout = await runLedgerForUser(
        userId,
        ['commodities'],
        this.deps.journalRepo,
        {
          includePriceDb: false,
        }
      );
    } catch {
      return [];
    }
    const out = new Set<string>();
    for (const line of stdout.split('\n')) {
      const sym = normalizeCommoditySymbol(line);
      if (sym) out.add(sym);
    }
    return Array.from(out);
  }

  /** Latest known price for every held commodity, with provenance and staleness. */
  async listKnownPrices(userId: string): Promise<KnownPrice[]> {
    const base = await this.resolveBaseCurrency(userId);
    const [held, manual, fetched, pivotLegs] = await Promise.all([
      this.listHeldCommodities(userId),
      this.deps.manualRepo.listForUser(userId),
      this.deps.commodityRepo.listForQuote(base),
      this.deps.commodityRepo.listBySymbol(PIVOT_SYMBOL),
    ]);

    const manualKeys = new Set(
      manual.map((row) =>
        priceKey(row.symbol, row.quote, utcDate(row.pricedAt))
      )
    );
    const fetchedKeys = new Set(
      fetched.map((row) => priceKey(row.symbol, row.quote, row.fetchedDate))
    );
    // A fiat priced by the Tether pivot has no `<fiat> → base` row of its own,
    // but its price IS fetched. Register the derived key (fiat, base, legDate)
    // so deriveSource labels it 'fetched' rather than falling through to
    // 'journal'. The `USDT → USD` anchor itself is skipped.
    const normalizedBase = normalizeCommoditySymbol(base) ?? base;
    for (const leg of pivotLegs) {
      const quote = normalizeCommoditySymbol(leg.quote) ?? leg.quote;
      if (quote === normalizedBase) continue;
      fetchedKeys.add(priceKey(quote, normalizedBase, leg.fetchedDate));
    }

    const today = utcDate(new Date());

    const rows = await mapWithConcurrency(
      held,
      PRICE_HISTORY_CONCURRENCY,
      async (symbol): Promise<KnownPrice> => {
        const symbolNormalized = normalizeCommoditySymbol(symbol);

        if (symbolNormalized && symbolNormalized === base) {
          return {
            symbol,
            price: 1,
            quote: base,
            date: null,
            ageDays: null,
            stale: false,
            source: 'base',
          };
        }

        const history = await this.listPriceHistory(userId, symbol, pivotLegs);
        const latest = latestGenuinePrice(history, base);

        if (!latest) {
          return {
            symbol,
            price: null,
            quote: null,
            date: null,
            ageDays: null,
            stale: false,
            source: 'none',
          };
        }

        const quoteNormalized =
          normalizeCommoditySymbol(latest.quote) ?? latest.quote;
        const ageDays = ageInDays(latest.date, today);
        return {
          symbol,
          price: latest.price,
          quote: quoteNormalized,
          date: latest.date,
          ageDays,
          stale: ageDays > STALE_THRESHOLD_DAYS,
          source: deriveSource({
            symbolNormalized,
            quoteNormalized,
            date: latest.date,
            base,
            manualKeys,
            fetchedKeys,
          }),
        };
      }
    );

    return rows.sort((a, b) =>
      a.symbol.localeCompare(b.symbol, undefined, { sensitivity: 'base' })
    );
  }

  /**
   * Latest known price for every held commodity, valued into a target currency.
   * Reuses the raw rows from `listKnownPrices` for provenance and staleness,
   * then re-values each non-target holding through ledger's full price graph in
   * a single `balance -X <target>` call driven by a throwaway probe journal. A
   * holding with no conversion path to the target yields `price: null`.
   *
   * `targetCurrency` is the user-facing display currency (their selector) — NOT
   * the USD pricing base that `resolveBaseCurrency` returns for storage. It
   * defaults to that pricing base only so existing callers stay valid.
   */
  async listKnownPricesInBase(
    userId: string,
    targetCurrency?: string
  ): Promise<KnownPrice[]> {
    // Normalize the target the same way held symbols are normalized (uppercased,
    // `$`→USD). getBaseCurrency can hand back a currency in any case (e.g.
    // `Kirt`), and every downstream `=== base` check compares against a
    // normalized symbol — and `-X` must target the same canonical form ledger
    // valued into — so an un-normalized base would null every row.
    const rawBase = targetCurrency ?? (await this.resolveBaseCurrency(userId));
    const base = normalizeCommoditySymbol(rawBase) ?? rawBase;
    const raw = await this.listKnownPrices(userId);

    // The base row is the target currency valued in itself, so represent it as
    // the identity `1 <target>` rather than its raw quote. For the USD default
    // the raw row is already `1 USD`, so this is a no-op there; for a non-USD
    // target it stops the held target currency from rendering at its raw
    // USD-quoted price (e.g. `1.10 USD`) among rows all valued in the target.
    // Its symbol (e.g. `$`), date, staleness and provenance are preserved.
    const toBaseRow = (row: KnownPrice): KnownPrice =>
      normalizeCommoditySymbol(row.symbol) === base
        ? { ...row, price: 1, quote: base }
        : { ...row, price: null, quote: null };

    // Probe only non-base commodities with a journal-safe name. Keep the raw
    // symbol as the row identity so results match back exactly.
    const probeSymbols = raw
      .filter(
        (row) =>
          normalizeCommoditySymbol(row.symbol) !== base &&
          probeName(row.symbol) !== null
      )
      .map((row) => row.symbol);

    if (probeSymbols.length === 0) return raw.map(toBaseRow);

    // Map each held symbol to its probe index once, so the final re-value pass
    // is linear rather than O(n²) via a per-row `indexOf` scan. First index
    // wins on the off chance two rows carry the same symbol.
    const symbolIndex = new Map<string, number>();
    probeSymbols.forEach((symbol, index) => {
      if (!symbolIndex.has(symbol)) symbolIndex.set(symbol, index);
    });

    // One balanced `1 <symbol>` transaction per commodity, indexed by position
    // so the account name carries no commodity-specific characters. Blank lines
    // separate transactions; an explicit offset balances each one. The bare
    // commodity name is always double-quoted, which is legal for every name and
    // is required for digit-bearing tickers (`1 1INCH` fails: "Unexpected char
    // '1'"). An optional bridge directive may be prepended.
    const buildJournal = (bridge: string): string =>
      bridge +
      probeSymbols
        .map((symbol, index) => {
          const name = probeName(symbol) as string;
          return `2000-01-01 * probe\n  Probe:c${index}    1 "${name}"\n  Offset:c${index}    -1 "${name}"\n`;
        })
        .join('\n');

    const runProbe = async (journal: string): Promise<string> => {
      const probePath = path.join(
        os.tmpdir(),
        `ledger-probe-${randomUUID()}.ledger`
      );
      try {
        await fs.writeFile(probePath, journal, 'utf-8');
        return await runLedgerForUser(
          userId,
          [
            '--file',
            probePath,
            'balance',
            '^Probe:c',
            '--flat',
            '--empty',
            '--no-total',
            '-X',
            base,
            '--format',
            BALANCE_BASE_FORMAT,
          ],
          this.deps.journalRepo
        );
      } finally {
        await fs.rm(probePath, { force: true }).catch(() => {});
      }
    };

    // Ledger builds that keep `$` and the literal `USD` distinct will not
    // bridge a `$`-priced holding into a `USD` base on their own, so seed the
    // identity `$` = 1 USD, dated in the distant past so any real `$`/USD price
    // in the user's journal takes precedence over it. Builds that canonicalize
    // `$` to `USD` (e.g. Ledger 3.4.x) reject that directive as a self-price
    // ("Assertion failed … source != price.commodity()") and abort the whole
    // parse — but they also already value `$` into `USD` natively, so the
    // bridge is redundant there. Try with the bridge, then retry without it on
    // failure to stay correct across both build behaviours — and remember which
    // build this binary is, so a canonicalizing build skips the known-fatal
    // bridge attempt (and its guaranteed retry) on every later render.
    // The bridge states `$` = 1 USD, a universal identity (the pricing base is
    // always USD), so it is valid for any target: a dollar-priced holding
    // reaches a non-USD target as `$`->USD->target. Only the ledger-build
    // viability gates it, not the target currency.
    const bridge = 'P 2000-01-01 $ 1 USD\n\n';
    const wantsBridge = getBridgeViability() !== 'aborts';
    let stdout: string | null = null;
    try {
      stdout = await runProbe(buildJournal(wantsBridge ? bridge : ''));
      if (wantsBridge) recordBridgeViable();
    } catch {
      if (wantsBridge) {
        recordBridgeAborts();
        stdout = await runProbe(buildJournal('')).catch(() => null);
      }
    }
    // Ledger failed outright → no valuation available; degrade to no-price rows.
    if (stdout === null) return raw.map(toBaseRow);

    const valued = parseBaseBalance(stdout);
    return raw.map((row) => {
      // The target valued in itself is the identity `1 <target>` (see toBaseRow).
      if (normalizeCommoditySymbol(row.symbol) === base)
        return { ...row, price: 1, quote: base };
      const index = symbolIndex.get(row.symbol);
      const hit = index !== undefined ? valued.get(index) : undefined;
      // Ledger emits `$` for dollar-denominated legs even when `base` is the
      // string `USD`, so normalize before comparing — otherwise a genuinely
      // convertible holding would be reported as having no price. Only the price
      // is re-valued; date, staleness and provenance ride along from the raw
      // base-quote row (ledger has no accessor for the selected price's date).
      return hit && normalizeCommoditySymbol(hit.commodity) === base
        ? { ...row, price: hit.price, quote: base }
        : { ...row, price: null, quote: null };
    });
  }
}
