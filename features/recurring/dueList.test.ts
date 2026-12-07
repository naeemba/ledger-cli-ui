import { describe, it, expect } from 'vitest';
import { buildDueList, occurrenceAmount } from './dueList';
import { parseRecurringFile } from '@/lib/journal/recurring';

const rules = parseRecurringFile(
  'main.ledger',
  [
    '~ every 1 months from 2026/01/05',
    '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
    '    ; :handled: 2026-05-05',
    '    ; Netflix',
    '    Expenses:Netflix                            USD 15',
    '    Assets:Checking                             USD -15',
    '',
    '~ Monthly',
    '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DKZ',
    '    Expenses:Rent                               USD 900',
    '    Assets:Checking                             USD -900',
    '',
  ].join('\n')
);

describe('buildDueList', () => {
  it('splits due (with backlog) from upcoming and flags unsupported', () => {
    const list = buildDueList(rules, '2026-07-16', '2026-08-15');
    expect(list.due.map((o) => o.date)).toEqual(['2026-06-05', '2026-07-05']);
    expect(list.due[0].overdue).toBe(true);
    expect(list.due[0].label).toBe('Netflix');
    expect(list.upcoming.map((o) => o.date)).toEqual(['2026-08-05']);
    expect(list.unsupported).toEqual([
      { ruleUid: '01HZX5G5KJDS9HQRYK8E5T0DKZ', period: 'Monthly' },
    ]);
  });

  it('rule without :handled: contributes no backlog', () => {
    const fresh = parseRecurringFile(
      'main.ledger',
      [
        '~ every 1 months from 2026/01/16',
        '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DAA',
        '    Expenses:Gym                             USD 20',
        '    Assets:Checking                          USD -20',
        '',
      ].join('\n')
    );
    const list = buildDueList(fresh, '2026-07-16', '2026-08-15');
    expect(list.due.map((o) => o.date)).toEqual(['2026-07-16']); // today only
  });

  it('skips budget-tagged rules entirely', () => {
    const withBudget = parseRecurringFile(
      'main.ledger',
      [
        '~ every 1 months from 2026/01/01',
        '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DBB',
        '    ; :budget:',
        '    Expenses:Food                            USD 400',
        '    Assets:Checking                          USD -400',
        '',
      ].join('\n')
    );
    const list = buildDueList(withBudget, '2026-07-17', '2026-08-16');
    expect(list.due).toEqual([]);
    expect(list.upcoming).toEqual([]);
    expect(list.unsupported).toEqual([]);
  });

  it('keeps every posting of an entry saved with two paying lines', () => {
    const [rule] = parseRecurringFile(
      'main.ledger',
      [
        '~ every 1 months from 2026/01/05',
        '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
        '    ; :handled: 2026-06-05',
        '    Expenses:Rent                               USD 900',
        '    Assets:Checking                             USD -700',
        '    Assets:Cash                                 USD -200',
        '',
      ].join('\n')
    );
    const { due } = buildDueList([rule], '2026-07-16', '2026-08-15');
    expect(due[0].label).toBe('Expenses:Rent');
    expect(due[0].postings).toEqual([
      { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-700', currency: 'USD' },
      { account: 'Assets:Cash', amount: '-200', currency: 'USD' },
    ]);
    expect(occurrenceAmount(due[0])).toBe('USD 900');
  });
});

describe('occurrenceAmount', () => {
  const posting = (account: string, amount: string) => ({
    account,
    amount,
    currency: 'USD',
  });

  it('shows a salary as money coming, without the sign it is booked with', () => {
    expect(
      occurrenceAmount({
        postings: [
          posting('Income:Salary', '-5000'),
          posting('Assets:Bank', '5000'),
        ],
      })
    ).toBe('USD 5000');
  });

  it('shows a bill as typed, from the first posting that has an amount', () => {
    expect(
      occurrenceAmount({
        postings: [
          posting('Expenses:Rent', ''),
          posting('Assets:Bank', '-900'),
        ],
      })
    ).toBe('USD -900');
    expect(occurrenceAmount({ postings: [] })).toBe('');
  });
});
