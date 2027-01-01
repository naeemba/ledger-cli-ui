import { promises as fs } from 'fs';
import path from 'path';
import {
  parseCommodityBlocks,
  serializeCommodityBlock,
  withDecimalPlaces,
  type CommodityBlock,
  type CommodityDefinition,
} from './blocks';
import { LockedError } from '@/lib/crypto/sessionKeys';
import { findDecimalCommaStart } from '@/lib/journal/decimalCommaStart';
import { ensureIncluded } from '@/lib/journal/include';
import {
  DEFINITIONS_NAME,
  GENERATED_PRICE_DB_NAME,
  VALID_EXTS,
} from '@/lib/journal/layout';
import { withUserLock } from '@/lib/journal/mutex';
import type {
  JournalLayout,
  JournalRepository,
} from '@/lib/journal/repository';
import { detectFirstPostingIndent } from '@/lib/journal/uid';
import { verifyUserJournal } from '@/lib/journal/verify';
import { createLogger } from '@/lib/log';
import { DEFINITIONS_BANNER } from '@/lib/prices/formatter';
import { pull, push, storageFailureMessage } from '@/lib/storage';
import type { DecimalMark } from '@/utils/amountParts';

const log = createLogger('commodities');

export type CommodityRow = CommodityBlock & {
  file: string;
  editable: boolean;
};

/** A file in the journal directory whose commodity blocks are listed: a
 * bare name (never a path), a journal extension, not the generated price DB. */
const isListedFile = (name: string): boolean =>
  path.basename(name) === name &&
  VALID_EXTS.includes(path.extname(name)) &&
  name !== GENERATED_PRICE_DB_NAME;

export type CommodityWriteResult =
  { ok: true } | { ok: false; message: string };

/**
 * A change to a journal file expressed against the original line
 * numbers: replace lines `startLine..endLine` (inclusive) with `text`
 * (`null` deletes the span), or append `append` after the last line when
 * `startLine`/`endLine` are out of range (used for `create`).
 */
type Splice = {
  startLine: number;
  endLine: number;
  text: string | null;
  append?: string;
};

/** What a block edit hands back: the splices to apply, or why it refused. */
type BlockChange = { splices: Splice[] } | { error: string };

/** Applies line-span splices to `source`, bottom-up, so line numbers named
 * by earlier splices stay valid as later ones are applied. Everything
 * outside a spliced span — including content between and after blocks —
 * passes through untouched. */
const applySplices = (source: string, splices: Splice[]): string => {
  const appended = splices.find((splice) => splice.append !== undefined);
  const inPlace = splices
    .filter((splice) => splice.append === undefined)
    .sort((a, b) => b.startLine - a.startLine);

  const lines = source.split('\n');
  for (const splice of inPlace) {
    const replacement = splice.text === null ? [] : splice.text.split('\n');
    lines.splice(
      splice.startLine,
      splice.endLine - splice.startLine + 1,
      ...replacement
    );
  }

  let text = lines.join('\n');
  if (appended?.append !== undefined) {
    const base = text.trimEnd() || DEFINITIONS_BANNER;
    text = `${base}\n\n${appended.append}`;
  }
  return text.endsWith('\n') ? text : `${text}\n`;
};

/**
 * CRUD over `commodity` directive blocks in the user's `definitions.ledger`.
 * Blocks found in other journal files (legacy `price-db.ledger`, hand-made
 * includes) are listed read-only, except that {@link raiseDecimals} may
 * rewrite their `format` line and {@link setNomarket} add or remove their
 * `nomarket` line, in place. Every mutation is verified with ledger
 * and rolled back if the resulting file set does not parse.
 */
export class CommodityDefinitionService {
  /**
   * `rebuildPriceDb` rewrites the user's generated price file from the
   * journal as it now stands, without taking the user lock or uploading:
   * {@link mutate} calls it while holding both. Left out, the file is kept as
   * it is.
   */
  constructor(
    private readonly repo: JournalRepository,
    private readonly rebuildPriceDb?: (userId: string) => Promise<void>
  ) {}

  async list(userId: string): Promise<CommodityRow[]> {
    // Storage down → list what's local. A locked session is refused: the
    // local files are another session's decrypted copy.
    await pull(userId).catch((error: unknown) => {
      if (error instanceof LockedError) throw error;
    });
    const layout = await this.repo.ensureLayout(userId);
    return this.readRows(layout, await findDecimalCommaStart(layout));
  }

  /**
   * The commodity the journal marks `default`, or null when none is. ledger
   * 3.4.1 keeps no trace of `default` anywhere it reports (a bare amount stays
   * bare), so the flag is read off the blocks; a block named by an alias
   * (`commodity Kirt` when KIRT has `alias Kirt`) is the commodity ledger folds
   * it into. Setting a default on the Commodities page clears the others in
   * `definitions.ledger`, but not a hand-written one in another file, so a
   * flag in `definitions.ledger` wins over one elsewhere. ensureLayoutCached
   * is the request's cached pull, so a page that also runs ledger pulls once.
   */
  async defaultSymbol(userId: string): Promise<string | null> {
    const rows = await this.readRows(
      await this.repo.ensureLayoutCached(userId)
    );
    const marked =
      rows.find((row) => row.isDefault && row.editable) ??
      rows.find((row) => row.isDefault);
    if (!marked) return null;
    return (
      rows.find((row) => row.aliases.includes(marked.symbol))?.symbol ??
      marked.symbol
    );
  }

  /** Without `decimalCommaStart`, a comma journal's decimals are misread: only
   * for a caller that ignores them, as finding it reads the whole journal. */
  private async readRows(
    layout: Pick<JournalLayout, 'dir'>,
    decimalCommaStart?: (file: string) => number
  ): Promise<CommodityRow[]> {
    const entries = await fs.readdir(layout.dir).catch(() => [] as string[]);
    const files = await Promise.all(
      entries.filter(isListedFile).map(async (name) => ({
        name,
        text: await this.repo
          .readFile(path.join(layout.dir, name))
          .catch(() => ''),
      }))
    );
    const rows: CommodityRow[] = files.flatMap(({ name, text }) =>
      parseCommodityBlocks(
        text,
        decimalCommaStart?.(path.join(layout.dir, name))
      ).map((block) => ({
        ...block,
        file: name,
        editable: name === DEFINITIONS_NAME,
      }))
    );
    return rows.sort((a, b) => a.symbol.localeCompare(b.symbol));
  }

  create(
    userId: string,
    definition: CommodityDefinition
  ): Promise<CommodityWriteResult> {
    return this.mutate(userId, (blocks, _current, endDecimalMark) => {
      if (blocks.some((block) => block.symbol === definition.symbol)) {
        return { error: `${definition.symbol} is already defined` };
      }
      const splices = this.defaultClearedSplices(blocks, definition);
      splices.push({
        startLine: Number.MAX_SAFE_INTEGER,
        endLine: Number.MAX_SAFE_INTEGER,
        text: null,
        append: serializeCommodityBlock(definition, endDecimalMark),
      });
      return { splices };
    });
  }

  update(
    userId: string,
    symbol: string,
    next: CommodityDefinition | { raw: string }
  ): Promise<CommodityWriteResult> {
    return this.mutate(userId, (blocks) => {
      const target = blocks.find((block) => block.symbol === symbol);
      if (!target) return { error: `${symbol} is not defined` };
      const others = blocks.filter((block) => block !== target);
      if ('raw' in next) {
        const claimed = parseCommodityBlocks(next.raw).find(
          (block) => block.isDefault
        );
        const splices = claimed
          ? this.defaultClearedSplices(others, claimed)
          : [];
        splices.push({
          startLine: target.startLine,
          endLine: target.endLine,
          text: next.raw,
        });
        return { splices };
      }
      const splices = this.defaultClearedSplices(others, next);
      splices.push({
        startLine: target.startLine,
        endLine: target.endLine,
        // Same symbol: keep the format line as written, only its number moves.
        text: serializeCommodityBlock(
          next.symbol === target.symbol
            ? { ...next, format: target.format }
            : next,
          target.decimalMark
        ),
      });
      return { splices };
    });
  }

  /**
   * Sets the decimals of `symbol`'s `format` line in `file`, wherever the
   * block lives, and touches nothing else: not the line's symbol placement,
   * not the block's other lines, not the file the block is in.
   */
  async raiseDecimals(
    userId: string,
    file: string,
    symbol: string,
    decimalPlaces: number
  ): Promise<CommodityWriteResult> {
    return this.mutateBlockIn(userId, file, symbol, (target, current) => {
      const index = target.formatLine;
      if (index === null) {
        return { error: `${symbol} needs exactly one format line to raise` };
      }
      const line = current.split('\n')[index];
      return {
        splices: [
          {
            startLine: index,
            endLine: index,
            text: withDecimalPlaces(line, decimalPlaces, target.decimalMark),
          },
        ],
      };
    });
  }

  /**
   * Adds or removes the `nomarket` line of `symbol`'s block in `file`,
   * wherever the block lives, and touches nothing else. An added line goes
   * last in the block, indented like the block's other lines.
   */
  async setNomarket(
    userId: string,
    file: string,
    symbol: string,
    nomarket: boolean
  ): Promise<CommodityWriteResult> {
    return this.mutateBlockIn(userId, file, symbol, (target, current) => {
      if (!nomarket) {
        return {
          splices: target.nomarketLines.map((index) => ({
            startLine: index,
            endLine: index,
            text: null,
          })),
        };
      }
      if (target.nomarket) return { splices: [] };
      const lines = current.split('\n');
      const indent = detectFirstPostingIndent(
        lines.slice(target.startLine, target.endLine + 1)
      );
      return {
        splices: [
          {
            startLine: target.endLine,
            endLine: target.endLine,
            text: `${lines[target.endLine]}\n${indent}nomarket`,
          },
        ],
      };
    });
  }

  /**
   * An in-place edit of `symbol`'s block in `file`, whichever listed file
   * that is: refuses an unlisted file and a symbol the file does not
   * declare, then hands the block to `change` for its splices.
   */
  private mutateBlockIn(
    userId: string,
    file: string,
    symbol: string,
    change: (target: CommodityBlock, current: string) => BlockChange
  ): Promise<CommodityWriteResult> {
    if (!isListedFile(file)) {
      return Promise.resolve({ ok: false, message: `${file} is not editable` });
    }
    return this.mutate(
      userId,
      (blocks, current) => {
        const target = blocks.find((block) => block.symbol === symbol);
        if (!target) return { error: `${symbol} is not defined in ${file}` };
        return change(target, current);
      },
      file
    );
  }

  remove(userId: string, symbol: string): Promise<CommodityWriteResult> {
    return this.mutate(userId, (blocks, current) => {
      const target = blocks.find((block) => block.symbol === symbol);
      if (!target) return { error: `${symbol} is not defined` };
      // Also drop one adjacent blank separator line, preferring the one
      // after the block so a leading header/comment stays attached above.
      const lines = current.split('\n');
      let endLine = target.endLine;
      if (lines[endLine + 1]?.trim() === '') endLine += 1;
      else if (
        target.startLine > 0 &&
        lines[target.startLine - 1]?.trim() === ''
      ) {
        return {
          splices: [{ startLine: target.startLine - 1, endLine, text: null }],
        };
      }
      return {
        splices: [{ startLine: target.startLine, endLine, text: null }],
      };
    });
  }

  /** Splices that take `default` off its other holders when the incoming
   * definition claims it. An opaque block loses only its `default` line; its
   * other lines stay as written. */
  private defaultClearedSplices(
    blocks: CommodityBlock[],
    incoming: CommodityDefinition
  ): Splice[] {
    if (!incoming.isDefault) return [];
    return blocks
      .filter((block) => block.isDefault && block.symbol !== incoming.symbol)
      .map((block) => ({
        startLine: block.startLine,
        endLine: block.endLine,
        text: block.opaque
          ? block.raw
              .split('\n')
              .filter((line) => !/^\s+default\s*$/.test(line))
              .join('\n')
          : serializeCommodityBlock(
              { ...block, isDefault: false },
              block.decimalMark
            ),
      }));
  }

  /**
   * Locked read-modify-write on `file` (definitions.ledger unless named; any
   * other file must already exist): parse current blocks,
   * let `change` produce a set of line-span splices against the untouched
   * source text, apply them bottom-up so earlier line numbers stay valid,
   * verify with ledger, roll back on rejection, push. Splicing (rather than
   * rebuilding the file from blocks) preserves any non-commodity content
   * that sits between or after blocks. `endDecimalMark` is the mark ledger
   * reads the file's end with, where a new block goes. Mirrors
   * JournalService.addTransaction's write flow.
   */
  private mutate(
    userId: string,
    change: (
      blocks: CommodityBlock[],
      current: string,
      endDecimalMark: DecimalMark
    ) => BlockChange,
    file: string = DEFINITIONS_NAME
  ): Promise<CommodityWriteResult> {
    return withUserLock(userId, async (): Promise<CommodityWriteResult> => {
      try {
        await pull(userId);
      } catch {
        return { ok: false, message: 'Journal is locked or unavailable.' };
      }
      const layout = await this.repo.ensureLayout(userId);
      const isDefinitionsFile = file === DEFINITIONS_NAME;
      const filePath = path.join(layout.dir, file);
      const original = await this.repo.readFile(filePath).catch(() => null);
      if (original === null && !isDefinitionsFile) {
        return { ok: false, message: `${file} no longer exists` };
      }
      // Only the definitions path touches main (to include the file).
      const mainOriginal = isDefinitionsFile
        ? await this.repo.readFile(layout.mainPath)
        : null;

      const current = original ?? '';
      const decimalCommaStart = (await findDecimalCommaStart(layout))(filePath);
      const blocks = parseCommodityBlocks(current, decimalCommaStart);
      const outcome = change(
        blocks,
        current,
        decimalCommaStart === Infinity ? '.' : ','
      );
      if ('error' in outcome) return { ok: false, message: outcome.error };
      // Already as asked (a stale page): nothing to write, rebuild or upload.
      if (outcome.splices.length === 0) return { ok: true };

      const nextText = applySplices(current, outcome.splices);

      const priceDbPath = path.join(layout.dir, GENERATED_PRICE_DB_NAME);
      const priceDbOriginal = await this.repo
        .readFile(priceDbPath)
        .catch(() => null);

      const restoreFile = async (target: string, text: string | null) => {
        if (text === null) await fs.rm(target, { force: true });
        else await this.repo.writeFileAtomic(target, text);
      };
      const restore = async () => {
        await restoreFile(filePath, original);
        if (mainOriginal !== null) {
          await this.repo.writeFileAtomic(layout.mainPath, mainOriginal);
        }
        await restoreFile(priceDbPath, priceDbOriginal);
      };
      await this.repo.writeFileAtomic(filePath, nextText);
      if (isDefinitionsFile) {
        await ensureIncluded(this.repo, layout.mainPath, filePath);
      }

      // The generated price file is rendered through the journal's aliases,
      // so a new `alias KIRT` collides with the old file's `P … KIRT` line
      // and aborts every read. Rebuild it here, inside the same check and
      // rollback, so a save never leaves a journal ledger cannot read.
      try {
        await this.rebuildPriceDb?.(userId);
      } catch (error) {
        log.error({ err: error }, 'price file rebuild during save failed');
        await restore();
        return {
          ok: false,
          message: 'Could not rebuild the price file, so nothing was saved.',
        };
      }
      // Read again: the rebuild may have written the generated price file.
      const verify = await verifyUserJournal(
        await this.repo.ensureLayout(userId)
      );
      if (!verify.ok) {
        await restore();
        return {
          ok: false,
          message: `Ledger rejected the definition: ${verify.message}`,
        };
      }
      try {
        await push(userId);
      } catch (error) {
        await restore();
        return {
          ok: false,
          message: storageFailureMessage(error),
        };
      }
      return { ok: true };
    });
  }
}
