import { execFile, type ExecFileOptions } from 'child_process';
import { promisify } from 'util';
import 'server-only';
import { exchangeFormat } from './exchangeFormat';
import { assertJournalConfined } from '@/lib/journal/confinement';
import type { JournalLayout } from '@/lib/journal/repository';

const execFilePromise = promisify(execFile);

/**
 * The args and env that pin a `ledger` run to exactly one user's files.
 *
 * Runs hermetically: ignores the server's `~/.ledgerrc` (`--init-file
 * /dev/null`) and its ambient `LEDGER_*` env. ledger 3 reads a variable for
 * every option it has (`LEDGER_<OPTION>`), so the whole prefix goes rather
 * than a list somebody has to remember to grow. A personal `LEDGER_PRICE_DB`
 * would otherwise be loaded on top of the journal, declaring commodities that
 * collide with the journal's own and aborting an otherwise valid parse.
 *
 * Shared so that every caller reads the same journal with the same settings —
 * a page and the command console disagreeing about a total is the one thing
 * the console cannot afford.
 *
 * Files are read in this order: the owner's `price-db.ledger`, the generated
 * price file, the journal. The owner's file goes first so its `alias`
 * declarations exist before any `P` line names the alias (a name ledger has
 * already auto-created cannot become an alias: pool.cc assertion). The
 * generated file goes as a plain `--file`, not `--price-db`, because ledger
 * reads `--price-db` before every `--file`. On a same-instant clash the file
 * read later wins, so writeUserPriceDb leaves out fetched rows the owner's
 * file already prices that day.
 */
export const hermeticLedgerInvocation = (
  mainPath: string,
  priceDbPath?: string | null,
  userPriceDbPath?: string | null
): { args: string[]; env: NodeJS.ProcessEnv } => {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (name.startsWith('LEDGER_')) delete env[name];
  }
  // Price-db `P` lines are written in UTC (formatLedgerDateTime); ledger reads
  // them, and its own "now", in its process time zone. Pin it so a server or
  // test machine east of UTC does not see a rate saved now as hours ahead.
  env.TZ = 'UTC';
  const args = ['--init-file', '/dev/null'];
  for (const file of [userPriceDbPath, priceDbPath, mainPath]) {
    if (file) args.push('--file', file);
  }
  return { args, env };
};

/** The files a ledger run reads; see hermeticLedgerInvocation for the order. */
export type LedgerFiles = Pick<JournalLayout, 'mainPath'> &
  Partial<Pick<JournalLayout, 'priceDbPath' | 'userPriceDbPath'>>;

type ExecOptions = {
  /**
   * The owner's files the guard judges when `files` hold a throwaway journal
   * the server wrote that `include`s them: it lies outside their folder, so
   * judging it would refuse every such run. Defaults to `files`.
   */
  ownerFiles?: LedgerFiles;
  timeout?: number;
  maxBuffer?: number;
};

/** Spawns ledger with `format` on stdin as the last journal file, if any. */
const runLedgerProcess = (
  baseArgs: string[],
  args: string[],
  format: string | null,
  options: ExecFileOptions
): Promise<{ stdout: string; stderr: string }> => {
  // Read last, so the journal's own formats and aliases win.
  const formatArgs = format === null ? [] : ['--file', '-'];
  const run = execFilePromise('ledger', [...baseArgs, ...formatArgs, ...args], {
    ...options,
    encoding: 'utf8',
  });
  if (format !== null) {
    // A ledger that stops on an earlier file closes the pipe unread (EPIPE);
    // `run` rejects with its reason, so the pipe's own error says nothing new.
    run.child.stdin?.on('error', () => {});
    run.child.stdin?.end(format);
  }
  return run;
};

/**
 * The one way to run `ledger`. Refuses a journal that reaches outside its
 * folder or runs code ({@link assertJournalConfined}, which throws
 * RefusedJournalDirectiveError) before ledger opens it, then runs ledger
 * hermetically over `files`. Rejects with execFile's error, `stderr` and all,
 * when ledger fails. hermeticLedger.guard.test.ts fails on a `ledger` exec
 * anywhere else, so a new caller cannot skip the guard.
 */
export const execHermeticLedger = async (
  files: LedgerFiles,
  args: string[],
  { ownerFiles = files, ...options }: ExecOptions = {}
): Promise<{ stdout: string; stderr: string }> => {
  await assertJournalConfined(
    ownerFiles.mainPath,
    ownerFiles.priceDbPath,
    ownerFiles.userPriceDbPath
  );
  const { args: baseArgs, env } = hermeticLedgerInvocation(
    files.mainPath,
    files.priceDbPath,
    files.userPriceDbPath
  );
  const run = (format: string | null) =>
    runLedgerProcess(baseArgs, args, format, { ...options, env });
  const format = exchangeFormat(args);
  try {
    return await run(format);
  } catch (error) {
    if (format === null || !String(error).includes('thousand-mark')) {
      throw error;
    }
    // The journal writes the currency `1.234,56`, so the sample must too.
    // ponytail: such a journal pays for two runs per conversion; remember the
    // mark by journal fingerprint if that shows.
    return run(exchangeFormat(args, ','));
  }
};
