import { describe, expect, it } from 'vitest';
import { hasOption } from './hasOption';

describe('hasOption', () => {
  it('matches an option typed in another case', () => {
    expect(hasOption(['KIRT', 'USD'], ' Kirt ')).toBe(true);
  });

  it('does not match part of an option', () => {
    expect(hasOption(['KIRT'], 'Kir')).toBe(false);
  });
});
