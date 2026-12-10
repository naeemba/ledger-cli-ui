import { describe, expect, it } from 'vitest';
import { extractTotal, mergePortfolio } from './parsePortfolio';
import {
  cashArgs,
  holdingsArgs,
  isCashCommodity,
  type CashContext,
} from '@/lib/commodities/cash';
import { parseAliasMap } from '@/lib/prices/definitions';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const JOURNAL = `commodity USD
commodity BTC
commodity USDT
commodity KIRT
    alias Kirt
    default
commodity AU$
    alias AUD
commodity "Sekke 2"

P 2026-01-01 BTC 50000 USD
P 2026-01-01 USDT 1 USD
P 2026-01-01 KIRT 0.01 USD
P 2026-01-01 AU$ 0.5 USD
P 2026-01-01 "Sekke 2" 300 USD

2026-01-01 Opening balances
    Assets:Bank             1000 USD
    Assets:Bank              300 AUD
    Assets:Bank            10000 KIRT
    Assets:Crypto:Wallet       2 BTC
    Assets:Crypto:Binance     50 USDT
    Assets:Crypto:Binance     20 USD
    Assets:Gold                3 "Sekke 2"
    Equity:Opening

2026-01-02 Lunch
    Expenses:Food              5 Kirt
    Assets:Bank
`;

const context = (overrides: Partial<CashContext> = {}): CashContext => ({
  journalDefault: 'KIRT',
  aliasMap: parseAliasMap(JOURNAL),
  kinds: new Map(),
  ...overrides,
});

const portfolio = (cash: CashContext) =>
  withLedgerJournal(JOURNAL, async (run) => {
    const commodities = (await run(['commodities']))
      .split('\n')
      .filter(Boolean);
    const holdings = holdingsArgs(commodities, cash);
    const format = ['--format', '%A|%T\n'];
    const [native, converted, total] = await Promise.all([
      run(['balance', ...holdings, '--flat', ...format]),
      run(['balance', ...holdings, '-X', 'USD', '--flat', ...format]),
      run(['balance', ...holdings, '-X', 'USD', '--depth', '1', ...format]),
    ]);
    return {
      rows: mergePortfolio(native, converted),
      total: extractTotal(total),
    };
  });

describe('portfolio holdings', () => {
  it('lists every non-cash asset wherever it sits, valued by ledger', async () => {
    const { rows, total } = await portfolio(context());
    expect(rows).toEqual([
      {
        account: 'Assets:Crypto:Binance',
        native: '50 USDT',
        converted: '50 USD',
      },
      {
        account: 'Assets:Crypto:Wallet',
        native: '2 BTC',
        converted: '100000 USD',
      },
      { account: 'Assets:Gold', native: '3 "Sekke 2"', converted: '900 USD' },
    ]);
    expect(total).toBe('100950 USD');
  });

  it('counts a case-variant of the journal default as cash', async () => {
    const { rows } = await portfolio(context({ journalDefault: 'Kirt' }));
    expect(rows.map((row) => row.account)).not.toContain('Assets:Bank');
  });

  it('lists a held currency nothing marks as cash', async () => {
    const { rows } = await portfolio(context({ journalDefault: null }));
    expect(rows).toContainEqual({
      account: 'Assets:Bank',
      native: '9995 KIRT',
      converted: '100 USD',
    });
  });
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

describe('cashArgs', () => {
  it('selects no posting when nothing is cash', () => {
    expect(cashArgs(['BTC'], context())).toEqual([
      '^Assets',
      '--limit',
      'false',
    ]);
  });
});
