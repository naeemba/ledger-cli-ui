import { describe, expect, it } from 'vitest';
import { ratePreview } from './format.util';

describe('ratePreview', () => {
  it('reads the typed rate both ways round', () => {
    expect(ratePreview('USDT', '301644', 'KIRT')).toBe(
      '1 USDT = 301,644 KIRT  ·  1 KIRT = 0.0000033151662 USDT'
    );
  });

  it('keeps a tiny inverse readable instead of rounding it to 0', () => {
    expect(ratePreview('BTC', '30164400000', 'KIRT')).toBe(
      '1 BTC = 30,164,400,000 KIRT  ·  1 KIRT = 0.000000000033151662 BTC'
    );
  });

  it('shows nothing until the row has both currencies and a positive rate', () => {
    expect(ratePreview('', '2', 'USD')).toBeNull();
    expect(ratePreview('KIRT', '', 'USD')).toBeNull();
    expect(ratePreview('KIRT', '0', 'USD')).toBeNull();
    expect(ratePreview('KIRT', 'abc', 'USD')).toBeNull();
  });
});
