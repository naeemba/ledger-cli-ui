import { describe, expect, it, vi } from 'vitest';
import { savedDefaultCurrency } from './savedDefaultCurrency';

vi.mock('@/lib/env', () => ({ env: { DEFAULT_CURRENCY: 'AUD' } }));

const aliasMap = new Map([['AUD', 'AU$']]);

describe('savedDefaultCurrency', () => {
  it('names a default saved as an alias by its commodity', () => {
    expect(savedDefaultCurrency('AUD', aliasMap)).toMatchObject({
      savedDefault: 'AU$',
      effective: 'AU$',
    });
  });

  it('falls back to the deployment default, named by its commodity', () => {
    expect(savedDefaultCurrency(null, aliasMap)).toEqual({
      savedDefault: null,
      envFallback: 'AU$',
      effective: 'AU$',
    });
  });
});
