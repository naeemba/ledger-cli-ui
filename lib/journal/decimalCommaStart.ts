import { promises as fs } from 'fs';
import path from 'path';
import { linesOutsideCommentBlocks } from './commentBlocks';
import {
  assertJournalConfined,
  includeTarget,
  isDecimalCommaLine,
  physicalPath,
  realpathOrNull,
  setsDecimalComma,
  spelledIncludeTarget,
} from './confinement';
import type { JournalLayout } from './repository';

/**
 * Where `--decimal-comma` takes effect in each journal file: the index of the
 * first line ledger reads with it on, `Infinity` when it never is. ledger
 * applies the option from its line onward, so in a file included above it
 * `format BTC 1,000` still means no decimals, and below it three.
 *
 * A file nothing includes yet answers for the top of the main file, where
 * `ensureIncluded` puts its include line.
 * ponytail: only an include's literal name is followed, so a file reached by a
 * pattern or by its name in another case also answers that way, and an option
 * set in one is missed. Match names with ledgerNameMatcher if a journal ever
 * includes its definitions or its option that way.
 */
export const findDecimalCommaStart = async (
  layout: Pick<JournalLayout, 'mainPath' | 'priceDbPath' | 'userPriceDbPath'>
): Promise<(file: string) => number> => {
  // Also answers for a refused journal, whose includes must not be followed.
  if (!(await setsDecimalComma(layout))) return () => Infinity;

  const { mainPath, priceDbPath, userPriceDbPath } = layout;
  const readable = await assertJournalConfined(
    mainPath,
    priceDbPath,
    userPriceDbPath
  );
  for (const root of [mainPath, priceDbPath, userPriceDbPath]) {
    const real = root && (await realpathOrNull(root));
    if (real) readable.add(real);
  }

  const starts = new Map<string, number>();
  let isSet = false;
  const currentStart = () => (isSet ? 0 : Infinity);

  const visit = async (file: string): Promise<void> => {
    // An include outside the user's folder is refused.
    if (!(await physicalPath(file))) return;
    const resolved = path.resolve(file);
    if (starts.has(resolved)) return;
    // Before the read: main may include a definitions file not written yet.
    starts.set(resolved, currentStart());
    // Only what the guard approved is read.
    const real = await realpathOrNull(file);
    if (!real || !readable.has(real)) return;
    const text = await fs.readFile(real, 'utf-8').catch(() => '');
    for (const [index, line] of linesOutsideCommentBlocks(text).entries()) {
      const target = spelledIncludeTarget(line);
      const included = target && includeTarget(file, target);
      if (included) await visit(included);
      else if (isDecimalCommaLine(line)) isSet = true;
      if (isSet && starts.get(resolved) === Infinity) {
        starts.set(resolved, index + 1);
      }
    }
  };

  // Price files first, as every ledger run reads them (utils/hermeticLedger.ts).
  for (const file of [userPriceDbPath, priceDbPath]) {
    if (file) await visit(file);
  }
  const mainStart = currentStart();
  await visit(mainPath);
  return (file) => starts.get(path.resolve(file)) ?? mainStart;
};
