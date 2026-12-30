import { promises as fs } from 'fs';
import { expect, it } from 'vitest';
import { loadBookBalances } from './bookBalances';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const OPENING = `2026/11/01 Opening
    Assets:Bank                      USD 100
    Equity:Opening
`;
const SALARY = `2026/12/05 Salary
    Assets:Bank                      USD 500.25
    Income:Salary
`;
const COFFEE = `2026/11/20 Coffee
    Expenses:Coffee                  USD 10
    Assets:Bank
`;

const booksOn = (
  date: string,
  main: string,
  extraFiles: Record<string, string> = {}
) =>
  withLedgerJournal(
    main,
    (_run, mainPath) =>
      loadBookBalances(
        { readFile: (file) => fs.readFile(file, 'utf8') },
        'someone',
        { mainPath, userPriceDbPath: null },
        date
      ),
    extraFiles
  );

const bank = (quantity: string) => [
  { account: 'Assets:Bank', quantity, commodity: 'USD' },
];

it('can check any day of one file in date order', async () => {
  const journal = [OPENING, COFFEE, SALARY].join('\n');
  expect(await booksOn('2026-11-30', journal)).toEqual({
    balances: bank('90'),
    checkable: true,
  });
  expect(await booksOn('2026-12-30', journal)).toEqual({
    balances: bank('590.25'),
    checkable: true,
  });
});

it('cannot check a day an included file runs past', async () => {
  const files = { '2026.ledger': [OPENING, SALARY].join('\n') };
  const main = 'include 2026.ledger\n';
  expect(await booksOn('2026-11-30', main, files)).toEqual({
    balances: bank('100'),
    checkable: false,
  });
  expect(await booksOn('2026-12-30', main, files)).toMatchObject({
    checkable: true,
  });
});

it('cannot check a day with an earlier entry below a later one', async () => {
  const journal = [OPENING, SALARY, COFFEE].join('\n');
  expect(await booksOn('2026-11-30', journal)).toEqual({
    balances: bank('90'),
    checkable: false,
  });
});
