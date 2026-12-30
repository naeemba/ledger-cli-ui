import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';
import { expect, it } from 'vitest';

// `%t` and `%T` print a converted amount too small for its currency's decimals
// as 0.00. The files below never print a converted one.
const ALLOWED = new Map([
  // Amounts as booked.
  ['features/reconcile/Reconcile.utils.ts', "'%t'"],
  ['features/notebook/notebookLedger.ts', "'%t'"],
  // Read for the account names alone.
  ['features/debts/getPersonDebts.ts', "'%A|%T\\n'"],
]);

const COMMENT = /\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm;

it('prints no report amount through a bare %t or %T', () => {
  const files = execFileSync('git', ['ls-files', '*.ts', '*.tsx'], {
    encoding: 'utf-8',
  })
    .split('\n')
    .filter((file) => file && !/\.test\.tsx?$/.test(file));
  const offenders = files.filter((file) =>
    /%[tT]\b/.test(
      readFileSync(file, 'utf-8')
        .replace(COMMENT, '')
        .replace(ALLOWED.get(file) ?? '', '')
    )
  );
  expect(offenders, 'use shownAmount (lib/balance/parse.ts)').toEqual([]);
});
