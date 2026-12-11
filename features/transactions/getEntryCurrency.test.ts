import { describe, expect, it, vi } from 'vitest';
import { getEntryCurrency } from './getEntryCurrency';

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'user' }),
}));
vi.mock('@/lib/commodities', () => ({
  commodityDefinitionService: { defaultSymbol: async () => null },
}));
vi.mock('@/lib/settings', async () => ({
  ...(await vi.importActual('@/lib/settings/commodityName')),
  getBaseCurrency: async () => 'AUD',
  getCommodityAliasMap: async () => new Map([['AUD', 'AU$']]),
}));

describe('getEntryCurrency', () => {
  it('names a base saved as an alias by its commodity', async () => {
    expect(await getEntryCurrency()).toBe('AU$');
  });
});
