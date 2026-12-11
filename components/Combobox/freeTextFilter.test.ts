import { describe, expect, it } from 'vitest';
import { FREE_TEXT_ITEM_VALUE, freeTextFilter } from './freeTextFilter';

const useRow = (search: string) => freeTextFilter(FREE_TEXT_ITEM_VALUE, search);

describe('freeTextFilter', () => {
  it('ranks an option holding the text unbroken above the "Use …" row', () => {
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

  it('ranks a scattered-only match below the "Use …" row, still shown', () => {
    const scattered = freeTextFilter('Expenses:Restaurant', 'Rent');
    expect(scattered).toBeGreaterThan(0);
    expect(scattered).toBeLessThan(useRow('Rent'));
  });

  it('still shows the "Use …" row when nothing matches', () => {
    expect(useRow('Brokerage')).toBeGreaterThan(0);
    expect(freeTextFilter('Assets:Bank', 'Brokerage')).toBe(0);
  });
});
