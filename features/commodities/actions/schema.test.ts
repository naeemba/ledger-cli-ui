import { describe, expect, it } from 'vitest';
import { raiseDecimalsSchema } from './schema';

describe('raiseDecimalsSchema', () => {
  // The raise only selects a block a file already declares, so it must take
  // symbols the write rule (symbolSchema) would refuse.
  it.each(['S&P 500', 'ELEVENCHARS'])(
    'accepts a declared symbol %s',
    (symbol) => {
      expect(
        raiseDecimalsSchema.safeParse({
          file: 'price-db.ledger',
          symbol,
          decimalPlaces: 8,
        }).success
      ).toBe(true);
    }
  );
});
