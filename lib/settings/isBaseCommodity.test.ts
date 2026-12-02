import { describe, expect, it } from 'vitest';
import { isBaseCommodity } from './isBaseCommodity';

describe('isBaseCommodity', () => {
  it('reads a currency symbol as its code', () => {
    expect(isBaseCommodity('$', 'USD')).toBe(true);
    expect(isBaseCommodity('€', 'USD')).toBe(false);
  });

  it('reads a symbol base as its code', () => {
    expect(isBaseCommodity('$', '$')).toBe(true);
    expect(isBaseCommodity('USD', '$')).toBe(true);
    expect(isBaseCommodity('€', '$')).toBe(false);
  });

  it('ignores case', () => {
    expect(isBaseCommodity('Kirt', 'KIRT')).toBe(true);
    expect(isBaseCommodity('GBP', 'USD')).toBe(false);
  });
});
