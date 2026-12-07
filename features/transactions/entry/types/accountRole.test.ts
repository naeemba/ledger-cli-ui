import { describe, it, expect } from 'vitest';
import {
  accountUnderRole,
  accountsForRole,
  classifyAccount,
} from './accountRole';

describe('classifyAccount', () => {
  it('maps the five standard roots', () => {
    expect(classifyAccount('Assets:Checking')).toBe('asset');
    expect(classifyAccount('Liabilities:Visa')).toBe('liability');
    expect(classifyAccount('Income:Salary')).toBe('income');
    expect(classifyAccount('Expenses:Groceries')).toBe('expense');
    expect(classifyAccount('Equity:Adjustments')).toBe('equity');
  });
  it('classifies a bare root with no subaccount', () => {
    expect(classifyAccount('Assets')).toBe('asset');
  });
  it('returns unknown for non-standard roots', () => {
    expect(classifyAccount('Funny:Money')).toBe('unknown');
    expect(classifyAccount('')).toBe('unknown');
  });
});

describe('accountsForRole', () => {
  it('filters accounts by role', () => {
    const accounts = [
      'Assets:Checking',
      'Assets:Savings',
      'Expenses:Food',
      'Income:Salary',
    ];
    expect(accountsForRole(accounts, 'asset')).toEqual([
      'Assets:Checking',
      'Assets:Savings',
    ]);
    expect(accountsForRole(accounts, 'expense')).toEqual(['Expenses:Food']);
    expect(accountsForRole(accounts, 'equity')).toEqual([]);
  });
});

describe('accountUnderRole', () => {
  const accounts = ['Assets:Bank:Blubank', 'Expenses:Food', 'Funds:Trip'];

  it('puts a name with no root under the role, so it counts as spending', () => {
    expect(accountUnderRole('Entertainment', 'expense', accounts)).toBe(
      'Expenses:Entertainment'
    );
    expect(accountUnderRole('Fun:Movies', 'expense', accounts)).toBe(
      'Expenses:Fun:Movies'
    );
    expect(accountUnderRole('Salary', 'income', accounts)).toBe(
      'Income:Salary'
    );
  });

  it('keeps a name already under one of the five roots, fixing its case', () => {
    expect(accountUnderRole('Expenses:Fun', 'expense', accounts)).toBe(
      'Expenses:Fun'
    );
    expect(accountUnderRole('Liabilities:Card', 'asset', accounts)).toBe(
      'Liabilities:Card'
    );
    expect(accountUnderRole('expenses:fun', 'expense', accounts)).toBe(
      'Expenses:fun'
    );
  });

  it("keeps a name under a root of the journal's own", () => {
    expect(accountUnderRole('Funds:Car', 'expense', accounts)).toBe(
      'Funds:Car'
    );
    expect(accountUnderRole('expenses:fun', 'expense', ['expenses:food'])).toBe(
      'expenses:fun'
    );
  });

  it('does not take a stray top-level account for a root', () => {
    expect(
      accountUnderRole('Entertainment', 'expense', [
        ...accounts,
        'Entertainment',
      ])
    ).toBe('Expenses:Entertainment');
  });

  it('picks the existing account a name matches in another case', () => {
    expect(accountUnderRole('food', 'expense', accounts)).toBe('Expenses:Food');
    expect(accountUnderRole('expenses:FOOD', 'expense', accounts)).toBe(
      'Expenses:Food'
    );
  });

  it('leaves a name alone when the role has no root', () => {
    expect(accountUnderRole('Wallet', 'unknown', accounts)).toBe('Wallet');
  });
});
