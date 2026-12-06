import { execFile } from 'child_process';
import { promisify } from 'util';
import { requireUser } from '@/lib/auth/require-user';
import { journalRepository } from '@/lib/journal';
import { assertJournalConfined } from '@/lib/journal/confinement';
import { getJournalCacheTag } from '@/lib/journal/layout';
import { hermeticLedgerInvocation } from '@/utils/hermeticLedger';
import { unstable_cache } from 'next/cache';
import { connection } from 'next/server';

const execFilePromise = promisify(execFile);

const LEDGER_CACHE_TTL_SECONDS = 60;

const buildExecLedger = (
  tag: string,
  fingerprint: string,
  env: NodeJS.ProcessEnv,
  mainPath: string,
  priceFiles: (string | null)[]
) =>
  unstable_cache(
    async (allArgs: string[]): Promise<string> => {
      // Inside the cache: a hit was produced by a run that passed the guard,
      // and any change to the journal changes the fingerprint in the key.
      await assertJournalConfined(mainPath, ...priceFiles);
      const { stdout } = await execFilePromise('ledger', allArgs, { env });
      return stdout;
    },
    ['ledger-cli-exec', tag, fingerprint],
    { revalidate: LEDGER_CACHE_TTL_SECONDS, tags: [tag] }
  );

type Options = {
  sortByDate?: boolean;
};

const runLedger = async (
  args: string[],
  options?: Options
): Promise<string> => {
  await connection();
  const user = await requireUser();
  // getFingerprint pulls the canonical journal into the local cache (so the
  // ledger CLI can read it) and returns the content fingerprint for the key.
  const fingerprint = await journalRepository.getFingerprint(user.id);
  // Same request-scoped cached lookup getFingerprint just resolved — no second
  // userSetting select or fs round-trip per runLedger call.
  const { mainPath, priceDbPath, userPriceDbPath } =
    await journalRepository.ensureLayoutCached(user.id);

  // Same hermetic args/env the command console uses, so a page and the console
  // never report different totals for the same journal.
  const { args: baseArgs, env } = hermeticLedgerInvocation(
    mainPath,
    priceDbPath,
    userPriceDbPath
  );
  if (options?.sortByDate ?? true) baseArgs.push('--sort', '-date');

  const execLedger = buildExecLedger(
    getJournalCacheTag(user.id),
    fingerprint,
    env,
    mainPath,
    [priceDbPath, userPriceDbPath]
  );
  return execLedger([...baseArgs, ...args]);
};

export default runLedger;
