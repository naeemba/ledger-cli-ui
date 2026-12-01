import { describe, expect, it } from 'vitest';
import { decimalsHint } from './decimalsHint';

describe('decimalsHint', () => {
  it('hints when the typed amount has more decimals than the commodity shows', () => {
    expect(decimalsHint('0.0001', 'BTC', { BTC: 2 })).toBe(
      'BTC is set to show 2 decimals, so this will display rounded.'
    );
    expect(decimalsHint('0.01', 'JOD', { JOD: 1 })).toBe(
      'JOD is set to show 1 decimal, so this will display rounded.'
    );
  });

  it('ignores trailing zeros, unknown commodities and amounts that fit', () => {
    expect(decimalsHint('0.100', 'BTC', { BTC: 2 })).toBeNull();
    expect(decimalsHint('12.34', 'BTC', { BTC: 2 })).toBeNull();
    expect(decimalsHint('0.0001', 'XYZ', { BTC: 2 })).toBeNull();
    expect(decimalsHint('', 'BTC', { BTC: 2 })).toBeNull();
  });
});
