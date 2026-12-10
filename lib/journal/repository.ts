import { cache } from 'react';
import { promises as fs } from 'fs';
import path from 'path';
import { eq, sql } from 'drizzle-orm';
import { assertJournalConfined } from './confinement';
import {
  DEFAULT_MAIN,
  GENERATED_PRICE_DB_NAME,
  PRICE_DB_NAME,
  getJournalDir,
} from './layout';
import { parseJournal } from './loader';
import { type ParsedJournal } from './parser';
import { userSetting } from '@/db/schema';
import type { DbInstance } from '@/lib/db/connection';
import { hasGeneratedBanner } from '@/lib/prices/formatter';
import { pullLocked, manifestRelName } from '@/lib/storage';
import type { ParsedTransaction } from '@/lib/transactions/model';

/**
 * Request-scoped dedup of the read-path pull. A single render fires ~8
 * concurrent reads (7× runLedger + recent-tx/stats), each of which needs the
 * canonical journal pulled into the local cache. Without this, the read-path
 * lock serializes them into N back-to-back ListObjectsV2 round-trips that all
 * return identical data. React's `cache()` coalesces same-userId callers in one
 * request to a single pull. Keyed by userId so distinct users don't collide.
 *
 * On a user's first read in this process it also rebuilds their price file
 * (see `rebuildPriceDbOnFirstRead`): that runs ledger and uploads to storage.
 * Both steps take the per-user lock, so never call this while holding
 * `withUserLock`.
 */
const cachedPull = cache(
  async (userId: string): Promise<{ fingerprint: string }> => {
    // Before the pull, so the fingerprint covers the rebuilt price file.
    // Imported here: lib/prices depends on this module.
    const { rebuildPriceDbOnFirstRead } =
      await import('@/lib/prices/firstRead');
    await rebuildPriceDbOnFirstRead(userId);
    return pullLocked(userId);
  }
);

/**
 * Request-scoped dedup of the layout resolution, same rationale as cachedPull:
 * every runLedger call needs the layout (userSetting select + fs checks), and a
 * dashboard render fires ~8 of them — without this each spawns two identical
 * selects. Read paths only; write paths (setMainFile & co.) keep calling the
 * uncached methods so a layout change is visible within the same request.
 */
const cachedRead = cache(
  async (
    repo: JournalRepository,
    userId: string
  ): Promise<{ fingerprint: string; layout: JournalLayout }> => {
    // After the pull: the layout is memoized for the whole request, and one
    // resolved first on a cold local cache finds no price files, so every
    // ledger run in the request would read the journal alone, with no
    // aliases, declarations or prices.
    const { fingerprint } = await cachedPull(userId);
    return { fingerprint, layout: await repo.ensureLayout(userId) };
  }
);

export type JournalLayout = {
  dir: string;
  mainFile: string;
  mainPath: string;
  priceDbPath: string | null;
  /**
   * The owner's own `price-db.ledger`, loaded ahead of the journal on every
   * run so its `commodity`/`alias` declarations and `P` lines take effect.
   * Null when there is none, when it is legacy fetcher output, or when the
   * journal already includes it (loading it twice would declare each alias
   * twice, which aborts ledger).
   */
  userPriceDbPath: string | null;
};

/**
 * File-level CRUD over the user's journal. No business logic, no validation,
 * no cache invalidation — those live in JournalService. Construct with a
 * DbInstance so tests can inject a fresh connection.
 */
export class JournalRepository {
  constructor(private readonly db: DbInstance) {}

  /** Resolves journal layout from the user row + filesystem. */
  async getLayout(userId: string): Promise<JournalLayout> {
    const rows = await this.db
      .select({ journalMain: userSetting.journalMain })
      .from(userSetting)
      .where(eq(userSetting.userId, userId))
      .limit(1);
    const mainFile = rows[0]?.journalMain ?? DEFAULT_MAIN;
    const dir = getJournalDir(userId);
    const mainPath = path.join(dir, mainFile);
    return {
      dir,
      mainFile,
      mainPath,
      ...(await this.findPriceFiles(dir, mainPath)),
    };
  }

  /** Ensures the journal directory exists and the main file is at least a stub. */
  async ensureLayout(userId: string): Promise<JournalLayout> {
    const layout = await this.getLayout(userId);
    await fs.mkdir(layout.dir, { recursive: true });
    try {
      await fs.access(layout.mainPath);
    } catch {
      const stub = `; Ledger journal for user ${userId}\n; Created ${new Date().toISOString()}\n`;
      await fs.writeFile(layout.mainPath, stub, 'utf-8');
    }
    return layout;
  }

  /** Updates the user's journalMain pointer, creating the setting row if needed. */
  async setMainFile(userId: string, mainFile: string): Promise<void> {
    await this.db
      .insert(userSetting)
      .values({ userId, journalMain: mainFile })
      .onConflictDoUpdate({
        target: userSetting.userId,
        // sql`now()` (DB clock) to match the createdAt/updatedAt convention.
        set: { journalMain: mainFile, updatedAt: sql`now()` },
      });
  }

  /** Removes the user's journal files locally but PRESERVES the storage manifest
   * (.manifest.json), so a subsequent push can diff against canonical and replace
   * it atomically (upload new + delete orphans) without first wiping canonical. */
  async resetLocalJournal(userId: string): Promise<void> {
    const dir = getJournalDir(userId);
    await fs.mkdir(dir, { recursive: true });
    const entries = await fs
      .readdir(dir, { withFileTypes: true })
      .catch(() => []);
    await Promise.all(
      entries
        .filter((e) => e.name !== manifestRelName)
        .map((e) =>
          fs.rm(path.join(dir, e.name), { recursive: true, force: true })
        )
    );
  }

  /** Reads a file by absolute path. */
  async readFile(absPath: string): Promise<string> {
    return fs.readFile(absPath, 'utf-8');
  }

  /** Atomic write via tmpfile + rename on the same filesystem. */
  async writeFileAtomic(absPath: string, content: string): Promise<void> {
    const tmp = absPath + '.tmp';
    await fs.writeFile(tmp, content, 'utf-8');
    await fs.rename(tmp, absPath);
  }

  /** Append-only write (atomic for sub-PIPE_BUF payloads). */
  async appendFile(absPath: string, content: string): Promise<void> {
    await fs.appendFile(absPath, content, 'utf-8');
  }

  /** Lists all transactions reachable from the user's main file. */
  async list(userId: string): Promise<ParsedJournal> {
    const { mainPath } = await this.getLayout(userId);
    return parseJournal(mainPath);
  }

  /** Finds a single transaction by UID across the user's journal. */
  async find(userId: string, uid: string): Promise<ParsedTransaction | null> {
    const { transactions } = await this.list(userId);
    return transactions.find((t) => t.uid === uid) ?? null;
  }

  /** Pulls the canonical journal into the local cache and returns the content
   * fingerprint. Used as the query cache-key input so any change (local or in
   * Garage) invalidates `unstable_cache`. Also guarantees the local stub exists.
   * The first call per user per process also rebuilds and uploads the price
   * file (see `cachedPull`). Takes the per-user lock: never call it while
   * holding `withUserLock`, the mutex is not reentrant. */
  async getFingerprint(userId: string): Promise<string> {
    return (await cachedRead(this, userId)).fingerprint;
  }

  /** Read-path ensureLayout, after the pull, deduped per request via React
   * cache(). Same lock rule as getFingerprint. */
  async ensureLayoutCached(userId: string): Promise<JournalLayout> {
    return (await cachedRead(this, userId)).layout;
  }

  /** getFingerprint and ensureLayoutCached in one call: outside a request,
   * where cache() does not memoize, calling both would pull twice. */
  pullAndResolveLayout(
    userId: string
  ): Promise<{ fingerprint: string; layout: JournalLayout }> {
    return cachedRead(this, userId);
  }

  /**
   * Resolves both price files. The system-owned one is the generated file, or
   * failing that a `price-db.ledger` the old fetcher wrote (it carries the
   * generated banner) until the next refresh writes
   * {@link GENERATED_PRICE_DB_NAME}. A `price-db.ledger` without the banner is
   * the owner's: see {@link JournalLayout.userPriceDbPath}.
   */
  private async findPriceFiles(
    dir: string,
    mainPath: string
  ): Promise<Pick<JournalLayout, 'priceDbPath' | 'userPriceDbPath'>> {
    const generated = path.join(dir, GENERATED_PRICE_DB_NAME);
    const hasGenerated = await fs.access(generated).then(
      () => true,
      () => false
    );
    const priceDb = path.join(dir, PRICE_DB_NAME);
    const text = await fs.readFile(priceDb, 'utf-8').catch(() => null);
    if (text === null) {
      return {
        priceDbPath: hasGenerated ? generated : null,
        userPriceDbPath: null,
      };
    }
    if (hasGeneratedBanner(text)) {
      return {
        priceDbPath: hasGenerated ? generated : priceDb,
        userPriceDbPath: null,
      };
    }
    // A refused journal fails every run anyway; the file is still handed over
    // so the refusal, not a missing price, is what the owner sees.
    const [included, realPriceDb] = await Promise.all([
      assertJournalConfined(mainPath).catch(() => new Set<string>()),
      fs.realpath(priceDb).catch(() => priceDb),
    ]);
    return {
      priceDbPath: hasGenerated ? generated : null,
      userPriceDbPath: included.has(realPriceDb) ? null : priceDb,
    };
  }
}
