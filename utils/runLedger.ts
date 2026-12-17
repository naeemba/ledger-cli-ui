import { requireUser } from '@/lib/auth/require-user';
import { journalRepository } from '@/lib/journal';
import { getJournalCacheTag } from '@/lib/journal/layout';
import { execHermeticLedger, type LedgerFiles } from '@/utils/hermeticLedger';
import { unstable_cache } from 'next/cache';
import { connection } from 'next/server';

const LEDGER_CACHE_TTL_SECONDS = 60;

const buildExecLedger = (tag: string, fingerprint: string) =>
  unstable_cache(
    // Inside the cache: a hit was produced by a run that passed the guard,
    // and any change to the journal changes the fingerprint in the key.
    async (files: LedgerFiles, args: string[]): Promise<string> =>
      (await execHermeticLedger(files, args)).stdout,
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
  // Pulls the canonical journal into the local cache (so the ledger CLI can
  // read it), then resolves the layout; both are shared by the request.
  const {
    fingerprint,
    layout: { mainPath, priceDbPath, userPriceDbPath },
  } = await journalRepository.pullAndResolveLayout(user.id);

  // Same hermetic args/env the command console uses, so a page and the console
  // never report different totals for the same journal.
  const sortArgs = (options?.sortByDate ?? true) ? ['--sort', '-date'] : [];
  return buildExecLedger(getJournalCacheTag(user.id), fingerprint)(
    { mainPath, priceDbPath, userPriceDbPath },
    [...sortArgs, ...args]
  );
};

export default runLedger;
