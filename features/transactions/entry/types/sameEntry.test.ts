import { describe, expect, it } from 'vitest';
import { isSameEntry } from './sameEntry';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import type { Posting } from '@/lib/transactions/posting';

const line = (
  account: string,
  amount: string,
  extra: Partial<Posting> = {}
): Posting => ({ account, amount, currency: 'USD', ...extra });

const food = line('Expenses:Food', '10');
const tip = line('Expenses:Tip', '2');
const paid = line('Assets:Cash', '-12');
const refund = line('Assets:Cash', '5');
const blank = line('Assets:Cash', '', { currency: '' });
const check = { assertion: { amount: '88', currency: 'USD' } };

describe('isSameEntry', () => {
  it('accepts the same lines, in another order across accounts', () => {
    expect(isSameEntry([food, tip, paid], [food, tip, paid])).toBe(true);
    expect(isSameEntry([paid, tip, food], [food, tip, paid])).toBe(true);
  });

  it('accepts one amount going blank or being written out', () => {
    expect(isSameEntry([food, tip, paid], [food, tip, blank])).toBe(true);
    expect(isSameEntry([food, tip, blank], [food, tip, paid])).toBe(true);
  });

  it('refuses a written amount ledger would not fill in', () => {
    const wrong = { ...paid, amount: '-11' };
    expect(isSameEntry([food, tip, blank], [food, tip, wrong])).toBe(false);
    const otherCommodity = { ...paid, currency: 'EUR' };
    expect(isSameEntry([food, tip, blank], [food, tip, otherCommodity])).toBe(
      false
    );
  });

  it('refuses a blank in place of an amount with a cost or a balance check', () => {
    const cost = { cost: { amount: '12', currency: 'USD' } };
    const sold = line('Assets:Cash', '-1', { currency: 'EUR', ...cost });
    expect(isSameEntry([food, tip, sold], [food, tip, blank])).toBe(false);
    expect(
      isSameEntry(
        [food, tip, { ...paid, ...check }],
        [food, tip, { ...blank, ...check }]
      )
    ).toBe(false);
  });

  it.each<[string, Posting]>([
    ['account', { ...tip, account: 'Expenses:Fee' }],
    ['amount', { ...tip, amount: '3' }],
    ['currency', { ...tip, currency: 'EUR' }],
    ['cost', { ...tip, cost: { amount: '2', currency: 'EUR' } }],
    ['balance check', { ...tip, ...check }],
    ['comment', { ...tip, comment: ':shared:' }],
  ])('refuses a changed %s', (_part, changed) => {
    expect(isSameEntry([food, tip, blank], [food, changed, blank])).toBe(false);
  });

  it('refuses a line lost, added or merged', () => {
    expect(isSameEntry([food, tip, paid], [food, paid])).toBe(false);
    expect(isSameEntry([food, paid], [food, tip, paid])).toBe(false);
    expect(isSameEntry([food, food, paid], [food, tip, paid])).toBe(false);
  });

  it('refuses a second changed line beside the blank one', () => {
    const changed = { ...food, amount: '99' };
    expect(isSameEntry([paid, food, tip], [blank, changed, tip])).toBe(false);
  });

  it('accepts two lines of one account changing places', () => {
    expect(isSameEntry([paid, refund, food], [refund, paid, food])).toBe(true);
  });

  it('refuses a line moving past a balance check on its own account', () => {
    const checked = { ...paid, ...check };
    expect(isSameEntry([checked, food, tip], [food, tip, checked])).toBe(true);
    expect(isSameEntry([checked, refund, food], [refund, checked, food])).toBe(
      false
    );
  });
});

describe('what ledger makes of the changes isSameEntry decides on', () => {
  const amounts = (entry: string) =>
    withLedgerJournal(
      `2026-01-01 Opening\n    Assets:Cash  USD 100\n    Equity:Opening\n\n2026-01-02 Test\n${entry}`,
      (run) =>
        run([
          'reg',
          '--format',
          '%(account) %(quantity(amount)) %(commodity(amount))\n',
        ])
    );

  it('fills a blank line with the written figure', async () => {
    const lines = '    Expenses:Food  USD 10.25\n    Expenses:Tip  USD 2\n';
    const filled = await amounts(`${lines}    Assets:Cash\n`);
    expect(filled).toContain('Assets:Cash -12.25 USD');
    expect(filled).toBe(await amounts(`${lines}    Assets:Cash  USD -12.25\n`));
  });

  it('reads a balance check after the lines above it on its account', async () => {
    const checked = '    Assets:Cash  USD -20 = USD 80\n';
    const refund = '    Assets:Cash  USD 5\n';
    const food = '    Expenses:Food  USD 15\n';
    await expect(amounts(checked + refund + food)).resolves.toContain('-20');
    await expect(amounts(refund + checked + food)).rejects.toThrow();
  });

  it('reads a balance check the same before and after lines on other accounts', async () => {
    const checked = '    Assets:Cash  USD -10 = USD 90\n';
    const others = '    Expenses:Food  USD 8\n    Expenses:Tip  USD 2\n';
    await expect(amounts(checked + others)).resolves.toContain('-10');
    await expect(amounts(others + checked)).resolves.toContain('-10');
  });

  it('refuses an entry whose written figure is a hair off', async () => {
    await expect(
      amounts(
        '    Expenses:Food  USD 12\n    Assets:Cash  USD -12.0000000001\n'
      )
    ).rejects.toThrow();
  });
});
