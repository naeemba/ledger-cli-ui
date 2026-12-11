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

  it('offers text an option partly matches exactly as typed', () => {
    const underAssets = (typed: string) => `Assets:${typed}`;
    expect(
      freeTextOption('Blubank', ['Assets:Bank:Blubank'], underAssets)
    ).toBe('Blubank');
  });

  it('offers nothing for text that is itself an option', () => {
    expect(freeTextOption('food', ['Food'], (typed) => typed)).toBeNull();
  });

  it('offers nothing for empty text', () => {
    expect(freeTextOption('', [], underExpenses)).toBeNull();
  });
});
