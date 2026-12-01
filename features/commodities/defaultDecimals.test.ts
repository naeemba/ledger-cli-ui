import { describe, expect, it } from 'vitest';
import { defaultDecimalPlaces } from './defaultDecimals';

describe('defaultDecimalPlaces', () => {
  it('opens known and mapped crypto at 8 decimals', () => {
    expect(defaultDecimalPlaces('BTC', [])).toBe(8);
    expect(defaultDecimalPlaces('SOL', ['SOL'])).toBe(8);
  });

  it('leaves a fiat symbol without a format', () => {
    expect(defaultDecimalPlaces('USD', ['SOL'])).toBeNull();
  });
});
