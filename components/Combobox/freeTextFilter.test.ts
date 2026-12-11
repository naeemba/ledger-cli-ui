import { describe, expect, it } from 'vitest';
import { FREE_TEXT_ITEM_VALUE, freeTextFilter } from './freeTextFilter';

describe('freeTextFilter', () => {
  it('ranks an option the text matches above the "Use …" row', () => {
    const option = freeTextFilter('Assets:Bank:Blubank', 'Blubank');
    const useRow = freeTextFilter(FREE_TEXT_ITEM_VALUE, 'Blubank');
    expect(option).toBeGreaterThan(useRow);
  });

  it('still shows the "Use …" row when nothing matches', () => {
    expect(freeTextFilter(FREE_TEXT_ITEM_VALUE, 'Brokerage')).toBeGreaterThan(
      0
    );
    expect(freeTextFilter('Assets:Bank', 'Brokerage')).toBe(0);
  });
});
