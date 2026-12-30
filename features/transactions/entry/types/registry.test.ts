// features/transactions/entry/types/registry.test.ts
import { describe, it, expect } from 'vitest';
import { TYPE_ADAPTERS, detectType } from './registry';
import { parseJournalFile } from '@/lib/journal/parser';
import { Transaction } from '@/lib/transactions/model';

const draft = (postings: object[]) =>
  ({
    date: '2026-06-29',
    payee: 'X',
    status: 'none' as const,
    note: '',
    postings,
  }) as never;

describe('TYPE_ADAPTERS', () => {
  it('lists the five adapters in spec order', () => {
    expect(TYPE_ADAPTERS.map((a) => a.id)).toEqual([
      'expense',
      'income',
      'transfer',
      'exchange',
      'fix-balance',
    ]);
  });
});

describe('detectType', () => {
  it('routes a clean expense to the expense adapter', () => {
    expect(
      detectType(
        draft([
          { account: 'Expenses:Groceries', amount: '42.50', currency: 'USD' },
          { account: 'Assets:Checking', amount: '-42.50', currency: 'USD' },
        ])
      )?.id
    ).toBe('expense');
  });
  it('routes no type when an amount is commodity-less', () => {
    expect(
      detectType(
        draft([
          { account: 'Expenses:Groceries', amount: '10', currency: '' },
          { account: 'Assets:Checking', amount: '', currency: 'USD' },
        ])
      )
    ).toBeNull();
  });
  it('routes an exchange to the exchange adapter', () => {
    expect(
      detectType(
        draft([
          {
            account: 'Assets:EUR',
            amount: '92',
            currency: 'EUR',
            cost: { amount: '100', currency: 'USD' },
          },
          { account: 'Assets:Checking', amount: '-100', currency: 'USD' },
        ])
      )?.id
    ).toBe('exchange');
  });
  it('routes a fix-balance to the fix-balance adapter', () => {
    expect(
      detectType(
        draft([
          {
            account: 'Assets:Checking',
            amount: '',
            currency: '',
            assertion: { amount: '1234.56', currency: 'USD' },
          },
          { account: 'Equity:Adjustments', amount: '', currency: '' },
        ])
      )?.id
    ).toBe('fix-balance');
  });
  it('classifies a multi-expense-line draft with a single payer as expense', () => {
    expect(
      detectType(
        draft([
          { account: 'Expenses:A', amount: '10', currency: 'USD' },
          { account: 'Expenses:B', amount: '10', currency: 'USD' },
          { account: 'Assets:Checking', amount: '-20', currency: 'USD' },
        ])
      )?.id
    ).toBe('expense');
  });
  it('returns null for a non-standard-root journal', () => {
    expect(
      detectType(
        draft([
          { account: 'Funny:Money', amount: '10', currency: 'USD' },
          { account: 'Other:Thing', amount: '-10', currency: 'USD' },
        ])
      )
    ).toBeNull();
  });
});

describe('detectType with extra items', () => {
  it('classifies an expense with a tip as expense', () => {
    const transaction = Transaction.of('2026-06-29', 'Diner', 'none', '', [
      { account: 'Expenses:Dining', amount: '100', currency: 'USD' },
      { account: 'Expenses:Tips', amount: '20', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-120', currency: 'USD' },
    ]);
    expect(detectType(transaction)?.id).toBe('expense');
  });

  it('classifies a transfer with a wire fee as transfer, not expense', () => {
    const transaction = Transaction.of('2026-06-29', 'Transfer', 'none', '', [
      { account: 'Assets:Savings', amount: '500', currency: 'USD' },
      { account: 'Expenses:WireFee', amount: '15', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-515', currency: 'USD' },
    ]);
    expect(detectType(transaction)?.id).toBe('transfer');
  });

  it('classifies income with a processor fee as income, not expense', () => {
    const transaction = Transaction.of('2026-06-29', 'Employer', 'none', '', [
      { account: 'Assets:Checking', amount: '970', currency: 'USD' },
      { account: 'Income:Salary', amount: '-1000', currency: 'USD' },
      { account: 'Expenses:Fees', amount: '30', currency: 'USD' },
    ]);
    expect(detectType(transaction)?.id).toBe('income');
  });

  it('classifies an exchange with a broker fee as exchange', () => {
    const transaction = Transaction.of(
      '2026-06-29',
      'Currency exchange',
      'none',
      '',
      [
        {
          account: 'Assets:BTC',
          amount: '1',
          currency: 'BTC',
          cost: { amount: '100', currency: 'USD' },
        },
        { account: 'Expenses:BrokerFee', amount: '2', currency: 'USD' },
        { account: 'Assets:Bank', amount: '-102', currency: 'USD' },
      ]
    );
    expect(detectType(transaction)?.id).toBe('exchange');
  });

  it('routes an entry paid from an equity account to its form', () => {
    const fromSamin = (postings: object[]) =>
      detectType(
        draft([
          ...postings,
          { account: 'Equity:Samin', amount: '', currency: '' },
        ])
      )?.id;
    expect(
      fromSamin([{ account: 'Expenses:Food', amount: '10', currency: 'USD' }])
    ).toBe('expense');
    expect(
      fromSamin([{ account: 'Assets:Bank', amount: '10', currency: 'USD' }])
    ).toBe('transfer');
    expect(
      fromSamin([
        {
          account: 'Assets:Crypto',
          amount: '0.1',
          currency: 'BTC',
          cost: { amount: '5000', currency: 'USD' },
        },
      ])
    ).toBe('exchange');
  });
  it('leaves money moved into an equity account to the raw editor', () => {
    expect(
      detectType(
        draft([
          { account: 'Equity:Samin', amount: '10', currency: 'USD' },
          { account: 'Assets:Bank', amount: '-10', currency: 'USD' },
        ])
      )
    ).toBeNull();
  });
});

describe('detectType, only for an entry its form writes back unchanged', () => {
  const typeOf = (lines: string[]) => {
    const [entry] = parseJournalFile(
      'main.ledger',
      `2026-06-29 X\n${lines.map((line) => `    ${line}\n`).join('')}`
    );
    expect(entry.unparsedLines).toEqual([]);
    return detectType(entry.withDefaultCurrency('Kirt'))?.id ?? null;
  };

  it.each([
    [
      'a transfer with a second line on its destination',
      [
        'Assets:Savings  USD 100',
        'Assets:Savings  USD -10',
        'Assets:Checking  USD -90',
      ],
    ],
    [
      'a transfer with two source lines',
      [
        'Assets:Savings  USD 100',
        'Assets:Checking  USD -60',
        'Assets:Checking  USD -40',
      ],
    ],
    [
      'an expense partly refunded to the paying account',
      ['Expenses:Food  USD 10', 'Assets:Cash  USD -15', 'Assets:Cash  USD 5'],
    ],
    [
      'an income received in two lines',
      [
        'Assets:Bank  USD 600',
        'Assets:Bank  USD 400',
        'Income:Salary  USD -1000',
      ],
    ],
    [
      'an exchange paid in two lines',
      [
        'Assets:Crypto  1 BTC @@ 50 USD',
        'Assets:Bank  USD -30',
        'Assets:Bank  USD -20',
      ],
    ],
    [
      'an exchange in one account with its checked paying line first',
      ['Assets:Broker  USD -200 = USD 800', 'Assets:Broker  1 AAPL @@ 200 USD'],
    ],
    [
      'a split whose checked paying amount would go blank',
      [
        'Expenses:Food  USD 10',
        'Expenses:Tip  USD 2',
        'Assets:Cash  USD -12 = USD 88',
      ],
    ],
  ])('leaves %s to Form and Raw', (_name, lines) => {
    expect(typeOf(lines)).toBeNull();
  });

  it.each([
    [
      'expense',
      'a fee line and a blank paying line',
      [
        'Expenses:Cigarette_Alcohol  7,025 Kirt',
        'Expenses:Wage  3.55 Kirt',
        'Assets:Bank:Blubank',
      ],
    ],
    [
      'fix-balance',
      'a blank difference account',
      ['Assets:Bank:Blubank  = 1,200 Kirt', 'Equity:Adjustments'],
    ],
    [
      'expense',
      'a blank paying line',
      ['Expenses:Food  USD 10', 'Assets:Cash'],
    ],
    [
      'expense',
      'its paying line first',
      ['Assets:Cash  USD -10', 'Expenses:Food  USD 10'],
    ],
    [
      'expense',
      'its checked paying line first',
      ['Assets:Cash  USD -10 = USD 90', 'Expenses:Food  USD 10'],
    ],
    [
      'income',
      'its checked bank line second',
      ['Income:Salary  USD -1000', 'Assets:Bank  USD 1000 = USD 5000'],
    ],
    [
      'exchange',
      'one account and its paying line first',
      ['Assets:Broker  USD -200', 'Assets:Broker  1 AAPL @@ 200 USD'],
    ],
  ])('opens as %s an entry with %s', (type, _name, lines) => {
    expect(typeOf(lines)).toBe(type);
  });
});
