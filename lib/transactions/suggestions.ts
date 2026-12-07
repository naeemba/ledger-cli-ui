import { cache } from 'react';
import 'server-only';
import { requireUser } from '@/lib/auth/require-user';
import { journalRepository } from '@/lib/journal';
import { assertJournalConfined } from '@/lib/journal/confinement';
import { getJournalCacheTag } from '@/lib/journal/layout';
import runLedger from '@/utils/runLedger';
import { unstable_cache } from 'next/cache';

const splitLines = (stdout: string): string[] =>
  stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

// A column-0 `account Expenses:Fun` line, `@account` and `!account` too. ledger
// declares the whole rest of the line, trailing comment included; this ends
// the name at two spaces or a tab, where a posting's name ends, so
// `account Expenses:Fun  ; movies` offers `Expenses:Fun`.
const ACCOUNT_DIRECTIVE = /^[!@]?account\s+(\S+(?: \S+)*)/;

/**
 * The accounts a journal file declares with `account` directives.
 *
 * ledger has no report for these: `accounts`, `balance --empty` and `xml` all
 * list only accounts a posting names (checked on 3.4.1), so a declared
 * category nobody has spent on yet could never be picked.
 */
// ponytail: reads the line alone, so a declaration inside `apply account` is
// offered without its prefix and one inside a `comment` block is offered
// anyway. Both only add a wrong option to a picker; track the blocks here if
// a journal relies on them.
export const declaredAccounts = (text: string): string[] =>
  text.split('\n').flatMap((line) => ACCOUNT_DIRECTIVE.exec(line)?.[1] ?? []);

// Every file ledger reads that an owner writes: the journal, their own
// `price-db.ledger`, and what those `include`. The generated price file holds
// only `P` lines. Cached like a ledger run: this is on every page, through the
// header's Add transaction button.
const buildDeclaredReader = (tag: string, fingerprint: string) =>
  unstable_cache(
    async (
      mainPath: string,
      userPriceDbPath: string | null
    ): Promise<string[]> => {
      const included = await assertJournalConfined(mainPath, userPriceDbPath);
      const files = [mainPath, userPriceDbPath, ...included].filter(
        (file): file is string => !!file
      );
      const texts = await Promise.all(
        files.map((file) => journalRepository.readFile(file).catch(() => ''))
      );
      return texts.flatMap(declaredAccounts);
    },
    ['declared-accounts', tag, fingerprint],
    { revalidate: 60, tags: [tag] }
  );

const getDeclaredAccounts = async (): Promise<string[]> => {
  const user = await requireUser();
  const fingerprint = await journalRepository.getFingerprint(user.id);
  const { mainPath, userPriceDbPath } =
    await journalRepository.ensureLayoutCached(user.id);
  return buildDeclaredReader(getJournalCacheTag(user.id), fingerprint)(
    mainPath,
    userPriceDbPath
  );
};

/**
 * Accounts to offer in a picker: the ones postings use, in ledger's order,
 * then the ones only declared, sorted. Used ones stay first so a form's
 * default (the first money account) is one the owner actually uses.
 */
// Once a request: the header's Add transaction button asks on every page, and
// a page with its own account pickers asks again.
export const getAccountSuggestions = cache(async (): Promise<string[]> => {
  try {
    const [used, declared] = await Promise.all([
      runLedger(['accounts']).then(splitLines),
      getDeclaredAccounts(),
    ]);
    return [...new Set([...used, ...[...declared].sort()])];
  } catch {
    return [];
  }
});

export const getPayeeSuggestions = async (): Promise<string[]> => {
  try {
    return splitLines(await runLedger(['payees']));
  } catch {
    return [];
  }
};
