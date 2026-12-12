import { describe, expect, it } from 'vitest';
import { FREE_TEXT_ITEM_VALUE, freeTextFilter } from './freeTextFilter';
import { freeTextOption } from './freeTextOption';

const useRow = (search: string) => freeTextFilter(FREE_TEXT_ITEM_VALUE, search);

describe('freeTextFilter', () => {
  it('ranks Assets:Bank:Blubank above "Use …" for "blubank": a contiguous match, any case', () => {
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

  it('ranks Use "Expenses:Rent" above Expenses:Restaurant for "Rent", which stays listed', () => {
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
