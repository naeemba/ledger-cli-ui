import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { PriceService } from './service';
import { makePriceService, seedUser } from './testHelpers';
import { resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';

// The real gate reads the crypto row through the app-wide database, which the
// test database does not share. These users have no encryption.
vi.mock('@/lib/crypto/gate', () => ({ cryptoStatus: async () => 'unset' }));

// `AU$` does not normalize to a provider symbol, so the Prices page used to
// match ledger's `-X AU$` output against nothing and show every row unpriced.
const AUSTRALIAN_JOURNAL = [
  'commodity AU$',
  '  alias AUD',
  '',
  'P 2026-07-01 AU$ 0.5 USD',
  'P 2026-07-01 BTC 40000 USD',
  '',
  '2026-07-02 * hold',
  '  Assets:A   1 BTC',
  '  Equity    -1 BTC',
  '',
  '2026-07-02 * hold',
  '  Assets:B   10 AU$',
  '  Equity    -10 AU$',
  '',
].join('\n');

describe('PriceService.listKnownPricesInBase with an aliased display currency', () => {
  let ctx: TestDbContext;
  let service: PriceService;

  beforeEach(async () => {
    resetObjectStore();
    ctx = await setupTestDb('prices-base-alias-');
    service = makePriceService(ctx);
    await seedUser(ctx, 'u-aud', AUSTRALIAN_JOURNAL, 'USD');
  });

  afterEach(async () => {
    await teardownTestDb(ctx);
  });

  it.each(['AU$', 'AUD'])(
    'values every holding into AU$ when the display currency is %s',
    async (displayCurrency) => {
      const rows = await service.listKnownPricesInBase(
        'u-aud',
        displayCurrency
      );
      const bySymbol = Object.fromEntries(rows.map((row) => [row.symbol, row]));

      // 1 BTC = 40000 USD / 0.5 USD-per-AU$, bridged by ledger's `-X`.
      expect(bySymbol.BTC).toMatchObject({ price: 80000, quote: 'AU$' });
      // The display currency valued in itself is the identity.
      expect(bySymbol['AU$']).toMatchObject({ price: 1, quote: 'AU$' });
    }
  );
});
