import { describe, expect, it } from 'vitest';
import {
  cashArgs,
  holdingsArgs,
  isCashCommodity,
  type CashContext,
} from './cash';
import { parseAliasMap } from '@/lib/prices/definitions';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const context = (overrides: Partial<CashContext> = {}): CashContext => ({
  journalDefault: 'KIRT',
  aliasMap: parseAliasMap(`commodity AU$
    alias AUD
`),
  kinds: new Map(),
  ...overrides,
});

describe('isCashCommodity', () => {
  it('reads an aliased fiat by its alias', () => {
    expect(isCashCommodity('AU$', context())).toBe(true);
    expect(isCashCommodity('AUD', context())).toBe(true);
  });

  it('lets a saved mapping override the ISO list', () => {
    expect(
      isCashCommodity(
        'USDT',
        context({ kinds: new Map([['USDT', { kind: 'fiat' }]]) })
      )
    ).toBe(true);
    expect(
      isCashCommodity(
        'AU$',
        context({ kinds: new Map([['AUD', { kind: 'crypto' }]]) })
      )
    ).toBe(false);
  });

  it('reads a fiat by its symbol', () => {
    expect(isCashCommodity('$', context())).toBe(true);
  });

  it('does not count a crypto as cash', () => {
    expect(isCashCommodity('BTC', context())).toBe(false);
  });
});

describe('an all-crypto journal', () => {
  const journal = `2026-01-01 Opening
    Assets:Crypto:Wallet       2 BTC
    Equity:Opening
`;
  const balance = (select: (commodities: string[]) => string[]) =>
    withLedgerJournal(journal, async (run) => {
      const commodities = (await run(['commodities']))
        .split('\n')
        .filter(Boolean);
      return run(['bal', ...select(commodities), '--flat']);
    });

  it('has no cash', async () => {
    const stdout = await balance((commodities) =>
      cashArgs(commodities, context(), 'Assets:Investments')
    );
    expect(stdout).toBe('');
  });

  it('holds all of it in the portfolio', async () => {
    const stdout = await balance((commodities) =>
      holdingsArgs(commodities, context())
    );
    expect(stdout).toContain('Assets:Crypto:Wallet');
    expect(stdout).toContain('2 BTC');
  });
});
