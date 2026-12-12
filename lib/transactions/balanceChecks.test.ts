import { describe, expect, it } from 'vitest';
import { droppedBalanceCheck } from './balanceChecks';
import type { Posting } from './posting';

const bank = { amount: '1000', currency: 'USD' };
const before: Posting[] = [
  { account: 'Expenses:Food', amount: '10', currency: 'USD' },
  { account: 'Assets:Bank', amount: '-10', currency: 'USD', assertion: bank },
];
const withBank = (bankLine: Partial<Posting> | null): Posting[] => [
  before[0],
  ...(bankLine ? [{ ...before[1], ...bankLine } as Posting] : []),
];

describe('droppedBalanceCheck', () => {
  it('lets an edit through that keeps the checked line', () => {
    expect(droppedBalanceCheck(before, withBank({ amount: '-12' }))).toBeNull();
  });

  it('refuses an edit that moves the checked line to another account', () => {
    expect(
      droppedBalanceCheck(before, withBank({ account: 'Assets:Cash' }))
    ).toBe(
      'This line has a balance check (Assets:Bank = USD 1000); keep its account, or remove the check in Raw and save before changing or removing the line'
    );
  });

  it('refuses an edit that removes the checked line', () => {
    expect(droppedBalanceCheck(before, withBank(null))).toMatch(
      /^This line has a balance check \(Assets:Bank = USD 1000\)/
    );
  });

  it('refuses an edit that blanks the checked amount', () => {
    expect(
      droppedBalanceCheck(before, withBank({ amount: '', currency: '' }))
    ).toBe(
      'This line has a balance check (= USD 1000); give it an amount or remove the check in Raw'
    );
  });

  it('lets Raw remove the check itself when its line stays', () => {
    expect(
      droppedBalanceCheck(before, withBank({ assertion: undefined }), {
        editedInRaw: true,
      })
    ).toBeNull();
  });

  it('refuses any other path that removes the check from a kept line', () => {
    expect(
      droppedBalanceCheck(before, withBank({ assertion: undefined }))
    ).toBe(
      'This line has a balance check (Assets:Bank = USD 1000); only Raw can remove it'
    );
  });

  it('refuses removing a checked line while another line stays on its account', () => {
    const fee: Posting = {
      account: 'Assets:Bank',
      amount: '-1',
      currency: 'USD',
    };
    expect(
      droppedBalanceCheck([...before, fee], [before[0], fee], {
        editedInRaw: true,
      })
    ).toBe(
      'This line has a balance check (Assets:Bank = USD 1000); keep its account, or remove the check in Raw and save before changing or removing the line'
    );
  });

  it('lets Raw change the value of a check on its line', () => {
    expect(
      droppedBalanceCheck(
        before,
        withBank({ assertion: { amount: '990', currency: 'USD' } }),
        { editedInRaw: true }
      )
    ).toBeNull();
  });

  it('leaves an account the entry assigns to Raw', () => {
    const assigned: Posting[] = [
      { account: 'Assets:Crypto', amount: '', currency: '', assertion: bank },
      { account: 'Expenses:Fees', amount: '', currency: '' },
    ];
    expect(droppedBalanceCheck(assigned, [assigned[1]])).toBeNull();
  });
});
