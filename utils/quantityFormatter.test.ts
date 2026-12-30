import { describe, expect, it } from 'vitest';
import {
  formatAxisTick,
  plainQuantity,
  quantityFormatter,
} from './quantityFormatter';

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

describe('formatAxisTick', () => {
  it.each([
    [16000000, '16,000,000'],
    [0, '0'],
    [0.000001, '0.000001'],
    [0.00000000255, '2.55E-9'],
    [-0.00000000255, '-2.55E-9'],
  ])('labels %d as %s', (value, tick) => {
    expect(formatAxisTick(value)).toBe(tick);
  });
});

describe('plainQuantity', () => {
  it.each([
    [0.0000000033333333, '0.0000000033333333'],
    [14314919.8072, '14314919.8072'],
    [-20, '-20'],
    [0, '0'],
  ])('writes %d as %s', (quantity, cell) => {
    expect(plainQuantity(quantity)).toBe(cell);
  });
});
