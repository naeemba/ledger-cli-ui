import { afterEach, describe, expect, it, vi } from 'vitest';
import { hermeticLedgerInvocation } from './hermeticLedger';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('hermeticLedgerInvocation', () => {
  // Price lines are written in UTC; a server east of UTC would otherwise read
  // a rate saved now as hours in the future.
  it('pins ledger to UTC whatever the server time zone', () => {
    vi.stubEnv('TZ', 'Asia/Tehran');
    expect(hermeticLedgerInvocation('/journal/main.ledger').env.TZ).toBe('UTC');
  });

  // The owner's price-db.ledger declares the aliases the generated prices and
  // the journal rely on, so it is read first and the journal last.
  it('reads the owner price file, the generated prices, then the journal', () => {
    const { args } = hermeticLedgerInvocation(
      '/journal/main.ledger',
      '/journal/generated-prices.ledger',
      '/journal/price-db.ledger'
    );
    expect(args).toEqual([
      '--init-file',
      '/dev/null',
      '--file',
      '/journal/price-db.ledger',
      '--file',
      '/journal/generated-prices.ledger',
      '--file',
      '/journal/main.ledger',
    ]);
  });
});
