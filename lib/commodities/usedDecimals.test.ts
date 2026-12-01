import { describe, expect, it } from 'vitest';
import {
  decimalsWarning,
  parseUsedDecimals,
  USED_DECIMALS_ARGS,
} from './usedDecimals';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const JOURNAL = `commodity BTC
\tformat BTC 1,000.00 ₿
\tnomarket

commodity "BTC2"
\tformat 1,000.00 "BTC2"

2024/02/20 buy
    Assets:Crypto:Wallet1     0.05 BTC @ 40,000.00 USD
    Assets:Bank

2024/02/21 transfer btc to bingx
    Assets:Crypto:Wallet1     -0.018187 BTC
    Assets:Crypto:Wallet1     -0.025888 BTC
    Expenses:Wage              0.00003744 BTC
    Expenses:Wage              0.00003744 BTC
    Assets:Crypto:Bingx        0.04 BTC

2024/02/22 quoted
    A     1,234,567.125 "BTC2"
    B
`;

describe('parseUsedDecimals', () => {
  it('reads the unrounded quantities ledger 3.4.1 hides behind a 2-decimal format', async () => {
    const used = await withLedgerJournal(JOURNAL, async (run) =>
      parseUsedDecimals(await run(USED_DECIMALS_ARGS))
    );
    // The display shows the 0.00003744 fee as BTC 0.00; the count does not.
    // The only USD posting is the elided one ledger computed, so it is skipped.
    expect(used).toEqual({ BTC: 8, BTC2: 3 });
  });

  it('ignores the full-precision amount ledger computes for an elided posting', async () => {
    const journal = `commodity USD
\tformat USD 1,000.00

2024/02/20 buy
    Assets:Crypto:Wallet1     0.00003744 BTC @ 40,123.45 USD
    Assets:Bank
`;
    const used = await withLedgerJournal(journal, async (run) =>
      parseUsedDecimals(await run(USED_DECIMALS_ARGS))
    );
    // Assets:Bank is USD -1.502221968 to ledger, but nobody wrote it.
    expect(used).toEqual({ BTC: 8 });
  });
});

describe('decimalsWarning', () => {
  it('warns when the declared format shows fewer decimals than postings use', () => {
    expect(decimalsWarning('BTC', 2, 8)).toEqual({
      target: 8,
      message:
        'BTC shows 2 decimals, but your journal uses up to 8. Amounts under 0.005 BTC show as 0, and transactions off by less than that are accepted.',
    });
  });

  it('caps the raise at the most decimals a format can be set to', () => {
    expect(decimalsWarning('ETH', 4, 18)?.target).toBe(8);
    expect(decimalsWarning('ETH', 8, 18)).toBeNull();
  });

  it('stays quiet without a format, without postings, or when the format is enough', () => {
    expect(decimalsWarning('BTC', null, 8)).toBeNull();
    expect(decimalsWarning('BTC', 2, undefined)).toBeNull();
    expect(decimalsWarning('USD', 2, 2)).toBeNull();
  });

  it('names a half-unit threshold for a 0-decimal format', () => {
    expect(decimalsWarning('IRR', 0, 2)?.message).toContain('under 0.5 IRR');
    expect(decimalsWarning('JOD', 1, 3)?.message).toContain('shows 1 decimal,');
  });
});
