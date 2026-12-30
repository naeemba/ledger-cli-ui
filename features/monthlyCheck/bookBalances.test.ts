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

it('cannot check a day an included card file runs past', async () => {
  const card = `2026/11/10 Shop
    Expenses:Shop                    USD 20
    Liabilities:Visa

2026/12/05 Shop
    Expenses:Shop                    USD 500
    Liabilities:Visa
`;
  const main = `include card.ledger\n\n${OPENING}`;
  expect(await booksOn('2026-11-30', main, { 'card.ledger': card })).toEqual({
    balances: bank('100'),
    checkable: false,
  });
});

it('cannot check a day an included file runs past under another root', async () => {
  const files = {
    '2026.ledger': [OPENING, SALARY]
      .join('\n')
      .replaceAll('Assets:Bank', 'Aktiva:Bank'),
  };
  expect(
    await booksOn('2026-11-30', 'include 2026.ledger\n', files)
  ).toMatchObject({ checkable: false });
});

it('can check a day whose leftover only later decimals bring up', async () => {
  const journal = `2026/11/01 Opening
    Assets:Exchange                  USDT 100.00
    Equity:Opening

2026/11/10 Buy
    Assets:Exchange                  BTC 0.0015 @ USDT 66666.60
    Assets:Exchange

2026/12/05 Reward
    Assets:Exchange                  USDT 0.1234
    Income:Reward
`;
  expect(await booksOn('2026-11-30', journal)).toMatchObject({
    checkable: true,
  });
});

it('can check a day when a place holds two lots of one commodity', async () => {
  const journal = `2026/11/01 Opening
    Assets:Exchange                  USDT 1000.00
    Equity:Opening

2026/11/10 Buy
    Assets:Exchange                  BTC 0.0015 @ USDT 66666.60
    Assets:Exchange

2026/11/12 Buy
    Assets:Exchange                  BTC 0.0010 @ USDT 70000.00
    Assets:Exchange
`;
  expect(await booksOn('2026-11-30', journal)).toEqual({
    balances: [
      { account: 'Assets:Exchange', quantity: '0.0025', commodity: 'BTC' },
      { account: 'Assets:Exchange', quantity: '830.0001', commodity: 'USDT' },
    ],
    checkable: true,
  });
});

it('can check a day with only a virtual posting out of order', async () => {
  const later = `2026/12/01 Set aside
    (Assets:Bank)                    USD -30
`;
  expect(await booksOn('2026-11-30', [later, OPENING].join('\n'))).toEqual({
    balances: bank('100'),
    checkable: true,
  });
});

it('can check a day with only plain Equity out of order', async () => {
  const later = `2026/12/05 Close
    Equity                           USD 5
    Income:Salary
`;
  expect(
    await booksOn('2026-11-30', [later, OPENING].join('\n'))
  ).toMatchObject({ checkable: true });
});

it('cannot check a day with a place that only starts like Equity out of order', async () => {
  const later = `2026/12/05 Salary
    EquityBank:Savings               USD 5
    Income:Salary
`;
  expect(
    await booksOn('2026-11-30', [later, OPENING].join('\n'))
  ).toMatchObject({ checkable: false });
});
