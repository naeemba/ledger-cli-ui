import { describe, expect, it } from 'vitest';
import { freeTextOption } from './freeTextOption';

describe('freeTextOption', () => {
  const underExpenses = (typed: string) => `Expenses:${typed}`;

  it('offers what the typed text becomes, not the text itself', () => {
    expect(freeTextOption('Fun', ['Expenses:Food'], underExpenses)).toBe(
      'Expenses:Fun'
    );
  });

  it('offers nothing when that is already an option', () => {
    expect(freeTextOption('Food', ['Expenses:Food'], underExpenses)).toBeNull();
  });

  it('offers nothing for empty text', () => {
    expect(freeTextOption('', [], underExpenses)).toBeNull();
  });
});
