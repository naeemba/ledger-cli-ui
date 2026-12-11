import { describe, expect, it } from 'vitest';
import { FREE_TEXT_ITEM_VALUE, freeTextFilter } from './freeTextFilter';
import { freeTextOption } from './freeTextOption';

const useRow = (search: string) => freeTextFilter(FREE_TEXT_ITEM_VALUE, search);

describe('freeTextFilter', () => {
  it('defaults "blubank" to Assets:Bank:Blubank: a contiguous match, any case, beats "Use …"', () => {
    expect(freeTextFilter('Assets:Bank:Blubank', 'Blubank')).toBeGreaterThan(
      useRow('Blubank')
    );
    expect(freeTextFilter('Assets:Bank:Blubank', 'blubank')).toBeGreaterThan(
      useRow('blubank')
    );
    expect(freeTextFilter('Assets:Bank:Blubank', 'Blubank ')).toBeGreaterThan(
      useRow('Blubank ')
    );
  });

  it('defaults "Rent" to Use "Expenses:Rent", Expenses:Restaurant listed below it', () => {
    expect(
      freeTextOption(
        'Rent',
        ['Expenses:Restaurant'],
        (typed) => `Expenses:${typed}`
      )
    ).toBe('Expenses:Rent');
    const scattered = freeTextFilter('Expenses:Restaurant', 'Rent');
    expect(scattered).toBeGreaterThan(0);
    expect(scattered).toBeLessThan(useRow('Rent'));
  });

  it('still shows the "Use …" row when nothing matches', () => {
    expect(useRow('Brokerage')).toBeGreaterThan(0);
    expect(freeTextFilter('Assets:Bank', 'Brokerage')).toBe(0);
  });
});
