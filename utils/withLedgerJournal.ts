import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import 'server-only';
import { hermeticLedgerInvocation } from '@/utils/hermeticLedger';

const execFilePromise = promisify(execFile);

/**
 * Runs the real `ledger` binary against a throwaway journal, in the same
 * hermetic shape `runLedger` uses. Tests use it to verify a command against a
 * synthetic journal rather than mock its output (CLAUDE.md); the monthly
 * check uses it to preview a transaction against a journal it `include`s.
 *
 * `run` takes the args that follow the hermetic base ones — it does NOT add
 * `runLedger`'s default `--sort -date`, so a test reproducing a production call
 * that keeps that default must pass it itself. `extraFiles` (relative path →
 * text) are written beside the journal so it can `include` them; `body` also
 * gets the journal's path. The temp directory is removed when `body` returns.
 */
export const withLedgerJournal = async <T>(
  journalText: string,
  body: (
    run: (args: string[]) => Promise<string>,
    journal: string
  ) => Promise<T>,
  extraFiles: Record<string, string> = {}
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
    const { args, env } = hermeticLedgerInvocation(journal);
    return await body(async (rest) => {
      const { stdout } = await execFilePromise('ledger', [...args, ...rest], {
        env,
      });
      return stdout;
    }, journal);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
};
