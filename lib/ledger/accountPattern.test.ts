import { expect, it } from 'vitest';
import { accountPattern } from './accountPattern';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const NAMES = [
  'Income',
  'Expenses:Food & Dining',
  'Liabilities:Loan (2024)',
  'Assets:A/B',
  'Assets:A.C',
  'Assets:C\\D',
  'Assets:E|F',
  'Assets:$x^[1]*{2}?+',
  'Assets:O\'Neil "x" 100% @me #1 =!',
  'Assets:Café',
];
// Each matches one of the names above when it is read as a loose pattern.
const LOOKALIKES = [
  'Expenses:Income Tax',
  'Incomes',
  'income',
  'Expenses:Food X Dining',
  'Liabilities:Loan 2024',
  'Assets:AXC',
  'Assets:E',
];

const JOURNAL = [
  '2026/07/01 Opening',
  ...NAMES.flatMap((name) => [`    ${name}  1 USD`, `    ${name}:Sub  1 USD`]),
  ...LOOKALIKES.map((name) => `    ${name}  1 USD`),
  '    Equity:Opening',
  '',
].join('\n');

it.each(NAMES)(
  'matches %s and its sub-accounts, nothing else (ledger 3.4.1)',
  (name) =>
    withLedgerJournal(JOURNAL, async (ledger) => {
      const stdout = await ledger([
        'register',
        '--format',
        '%(account)\n',
        accountPattern(name),
      ]);
      expect(stdout.trim().split('\n')).toEqual([name, `${name}:Sub`]);
    })
);
