import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';

// execHermeticLedger runs the confinement guard before ledger opens a file.
// Anything else that spawns ledger, or builds its invocation by hand, can skip
// it: one user reading another's journal through `include`, or a `python`
// block running on the server.
const ALLOWED = new Set([
  'utils/hermeticLedger.ts',
  'utils/hermeticLedger.test.ts',
  'utils/hermeticLedger.guard.test.ts',
  // `ledger --help`, which reads no journal.
  'lib/ledger/console-command.test.ts',
]);

// Production code may not spawn anything outside the wrapper, however it
// names the binary; a test only may not spawn ledger.
const SPAWNS_LEDGER = /child_process[\s\S]*['"`]ledger(['"`]|\s)/;
const isTest = (file: string) => /\.test\.tsx?$|^lib\/test-utils\//.test(file);

describe('ledger runs only through execHermeticLedger', () => {
  it('finds no other file that spawns ledger or builds its invocation', () => {
    const files = execFileSync(
      'git',
      ['ls-files', '*.ts', '*.tsx', '*.js', '*.mjs', '*.cjs'],
      { encoding: 'utf-8' }
    )
      .split('\n')
      .filter((file) => file && !ALLOWED.has(file));
    const offenders = files.filter((file) => {
      const text = readFileSync(file, 'utf-8');
      const spawns = isTest(file)
        ? SPAWNS_LEDGER.test(text)
        : text.includes('child_process');
      return spawns || text.includes('hermeticLedgerInvocation');
    });
    expect(
      offenders,
      'run ledger through execHermeticLedger (utils/hermeticLedger.ts)'
    ).toEqual([]);
  });

  it('would catch a direct exec', () => {
    expect(
      SPAWNS_LEDGER.test(
        "import { execFile } from 'child_process';\nexecFile('ledger', args);"
      )
    ).toBe(true);
  });
});
