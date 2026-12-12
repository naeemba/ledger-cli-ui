import { describe, it, expect } from 'vitest';
import { debtsRowsToCsv } from './csv';
import type { PersonDebt } from '@/features/debts';

const debt = (over: Partial<PersonDebt>): PersonDebt => ({
  person: 'Alex',
  quantity: 30,
  commodity: 'USD',
  amount: 'USD 30.00',
  direction: 'owes-you',
  balances: [],
  ...over,
});

describe('debtsRowsToCsv', () => {
  it('emits only the header row for empty input', () => {
    expect(debtsRowsToCsv([])).toBe('person,direction,net,currency\n');
  });

  it('emits one row per person with a readable direction', () => {
    expect(
      debtsRowsToCsv([
        debt({ person: 'Alex', amount: '30.00', direction: 'owes-you' }),
        debt({
          person: 'Carol',
          quantity: -100,
          amount: '100.00',
          direction: 'you-owe',
        }),
      ])
    ).toBe(
      'person,direction,net,currency\nAlex,owes you,30.00,USD\nCarol,you owe,100.00,USD\n'
    );
  });

  it('writes a person ledger could not convert once per commodity, in its own', () => {
    expect(
      debtsRowsToCsv([
        {
          person: 'Gita',
          unconverted: true,
          balances: [
            {
              quantity: -20,
              commodity: 'GBP',
              amount: 'GBP 20.00',
              direction: 'you-owe',
            },
            {
              quantity: 6758,
              commodity: 'Kirt',
              amount: 'Kirt 6758',
              direction: 'owes-you',
            },
          ],
        },
      ])
    ).toBe(
      'person,direction,net,currency\nGita,you owe,GBP 20.00,GBP\nGita,owes you,Kirt 6758,Kirt\n'
    );
  });

  it('writes a quoted commodity without its quotes', () => {
    expect(debtsRowsToCsv([debt({ amount: '5', commodity: '"1INCH"' })])).toBe(
      'person,direction,net,currency\nAlex,owes you,5,1INCH\n'
    );
  });
});
