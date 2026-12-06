import 'server-only';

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
