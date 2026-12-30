import { describe, expect, it } from 'vitest';
import { quantityFormatter } from './quantityFormatter';

describe('quantityFormatter', () => {
  it.each([
    [1 / 12000000000, '0.000000000083333333'],
    [0.6 / 0.4, '1.5'],
    [14314919.8072, '14,314,919.8072'],
    [0, '0'],
  ])('prints %d as %s', (quantity, shown) => {
    expect(quantityFormatter.format(quantity)).toBe(shown);
  });
});
