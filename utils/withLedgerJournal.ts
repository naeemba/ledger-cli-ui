import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import 'server-only';
import type { JournalLayout } from '@/lib/journal/repository';
import { execHermeticLedger, type LedgerFiles } from '@/utils/hermeticLedger';

export type OwnerFiles = Pick<JournalLayout, 'mainPath' | 'userPriceDbPath'>;

type Body<T> = (
  run: (args: string[]) => Promise<string>,
  journal: string
) => Promise<T>;

/**
 * Runs the real `ledger` binary against a throwaway journal, in the same
 * hermetic shape `runLedger` uses. Tests use it to verify a command against a
 * synthetic journal rather than mock its output (CLAUDE.md).
 *
 * `run` takes the args that follow the hermetic base ones — it does NOT add
 * `runLedger`'s default `--sort -date`, so a test reproducing a production call
 * that keeps that default must pass it itself. `extraFiles` (relative path →
 * text) are written beside the journal so it can `include` them; `body` also
 * gets the journal's path. The temp directory is removed when `body` returns.
 *
 * The guard judges the throwaway journal itself (execHermeticLedger).
 */
export const withLedgerJournal = <T>(
  journalText: string,
  body: Body<T>,
  extraFiles: Record<string, string> = {}
): Promise<T> => withThrowawayJournal(journalText, body, extraFiles);

/**
 * {@link withLedgerJournal} over a journal that includes the owner's
 * price-db.ledger, then their journal, then holds `text`: what a probe of a
 * candidate entry reads. The price-db goes first so its aliases exist before
 * the journal names them. The guard judges those two owner files in the
 * throwaway journal's place, which lies outside their folder.
 */
export const withOwnerJournal = <T>(
  owner: OwnerFiles,
  text: string,
  body: Body<T>
): Promise<T> =>
  withOwnerText(owner, `include ${owner.mainPath}\n\n${text}\n`, body);

/**
 * {@link withOwnerJournal} with `text` in place of the whole journal: lines
 * taken from the owner's journal, such as those ahead of one entry, and any new
 * entries to try after them. The guard judges the owner's files, not `text`.
 */
export const withOwnerText = <T>(
  { mainPath, userPriceDbPath }: OwnerFiles,
  text: string,
  body: Body<T>
): Promise<T> => {
  const priceDbInclude = userPriceDbPath ? `include ${userPriceDbPath}\n` : '';
  return withThrowawayJournal(
    `${priceDbInclude}${text}`,
    body,
    {},
    { mainPath, userPriceDbPath }
  );
};

const withThrowawayJournal = async <T>(
  journalText: string,
  body: Body<T>,
  extraFiles: Record<string, string>,
  ownerFiles?: LedgerFiles
): Promise<T> => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ledger-journal-'));
  try {
    const journal = path.join(directory, 'main.ledger');
    await fs.writeFile(journal, journalText);
    for (const [name, text] of Object.entries(extraFiles)) {
      const file = path.join(directory, name);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, text);
    }
    return await body(
      async (args) =>
        (await execHermeticLedger({ mainPath: journal }, args, { ownerFiles }))
          .stdout,
      journal
    );
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
};
