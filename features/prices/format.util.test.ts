import { describe, expect, it } from 'vitest';
import { ratePreview } from './format.util';

describe('ratePreview', () => {
  it('reads the typed rate both ways round', () => {
    expect(ratePreview('USDT', '301644', 'KIRT')).toBe(
      '1 USDT = 301,644 KIRT  ·  1 KIRT = 0.00000332 USDT'
    );
  });

  it('shows nothing until the row has both currencies and a positive rate', () => {
    expect(ratePreview('', '2', 'USD')).toBeNull();
    expect(ratePreview('KIRT', '', 'USD')).toBeNull();
    expect(ratePreview('KIRT', '0', 'USD')).toBeNull();
    expect(ratePreview('KIRT', 'abc', 'USD')).toBeNull();
  });
});
