import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  holdingsCsvArgs,
  loadPortfolio,
  parseHoldingsCsvRows,
} from './parsePortfolio';
import { holdingsArgs, type CashContext } from '@/lib/commodities/cash';
import { parseAliasMap } from '@/lib/prices/definitions';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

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

const cashPortfolio = (cash: CashContext) =>
  withLedgerJournal(JOURNAL, async (run) => {
    const commodities = (await run(['commodities']))
      .split('\n')
      .filter(Boolean);
    return loadPortfolio(run, holdingsArgs(commodities, cash), 'USD');
  });

describe('portfolio holdings', () => {
  it('lists every non-cash asset wherever it sits, valued by ledger', async () => {
    const { rows, total } = await cashPortfolio(context());
    expect(rows).toEqual([
      {
        account: 'Assets:Crypto:Binance',
        native: ['50 USDT'],
        converted: ['50.00 USD'],
      },
      {
        account: 'Assets:Crypto:Wallet',
        native: ['2 BTC'],
        converted: ['100000.00 USD'],
      },
      {
        account: 'Assets:Gold',
        native: ['3 "Sekke 2"'],
        converted: ['900.00 USD'],
      },
    ]);
    expect(total).toEqual(['100950.00 USD']);
  });

  it('counts a case-variant of the journal default as cash', async () => {
    const { rows } = await cashPortfolio(context({ journalDefault: 'Kirt' }));
    expect(rows.map((row) => row.account)).not.toContain('Assets:Bank');
  });

  it('lists a held currency nothing marks as cash', async () => {
    const { rows } = await cashPortfolio(context({ journalDefault: null }));
    expect(rows).toContainEqual({
      account: 'Assets:Bank',
      native: ['9995 KIRT'],
      converted: ['99.95 USD'],
    });
  });
});

// The owner's layout: commodities and prices in price-db.ledger, read before
// the journal as runLedger does, and a wallet holding several coins.
const PRICE_DB = `commodity KIRT
    default
commodity DAI
commodity POL
commodity USDT
commodity XYZ

P 2026-01-01 DAI 100 KIRT
P 2026-01-01 POL 20 KIRT
P 2026-01-01 USDT 100 KIRT
`;

const WALLET_JOURNAL = `2026-01-01 Opening balances
    Assets:Crypto:First      0.5 DAI
    Assets:Crypto:First        3 POL
    Assets:Crypto:First       10 USDT
    Assets:Crypto:First        2 XYZ
    Assets:Crypto:Second       1 USDT
    Equity:Opening
`;

const wallet = <T>(body: (run: (args: string[]) => Promise<string>) => T) =>
  withLedgerJournal(
    WALLET_JOURNAL,
    async (run, journal) => {
      const priceDb = path.join(path.dirname(journal), 'price-db.ledger');
      return body((args) => run(['--file', priceDb, ...args]));
    },
    { 'price-db.ledger': PRICE_DB }
  );

describe('an account holding several commodities', () => {
  const holdings = ['^Assets'];

  it('shows every commodity in the native and value columns', async () => {
    const { rows, total } = await wallet((run) =>
      loadPortfolio(run, holdings, 'KIRT')
    );
    expect(total).toEqual(['KIRT1210', '2 XYZ']);
    expect(rows).toEqual([
      {
        account: 'Assets:Crypto:First',
        native: ['0.5 DAI', '3 POL', '10 USDT', '2 XYZ'],
        converted: ['KIRT1110', '2 XYZ'],
      },
      {
        account: 'Assets:Crypto:Second',
        native: ['1 USDT'],
        converted: ['KIRT100'],
      },
    ]);
  });

  it('exports one CSV row per commodity, each with its own value', async () => {
    const rows = await wallet(async (run) =>
      parseHoldingsCsvRows(await run(holdingsCsvArgs(holdings, 'KIRT')))
    );
    expect(rows).toEqual([
      {
        account: 'Assets:Crypto:First',
        quantity: '0.5',
        commodity: 'DAI',
        value: 'KIRT50',
      },
      {
        account: 'Assets:Crypto:First',
        quantity: '3',
        commodity: 'POL',
        value: 'KIRT60',
      },
      {
        account: 'Assets:Crypto:First',
        quantity: '10',
        commodity: 'USDT',
        value: 'KIRT1000',
      },
      {
        account: 'Assets:Crypto:Second',
        quantity: '1',
        commodity: 'USDT',
        value: 'KIRT100',
      },
      {
        account: 'Assets:Crypto:First',
        quantity: '2',
        commodity: 'XYZ',
        value: '2 XYZ',
      },
    ]);
  });
});

describe('the portfolio total', () => {
  it('keeps the converted sum when an unpriced commodity sorts before it', async () => {
    const journal = `P 2026-01-01 BTC 100 USD

2026-01-01 Opening balances
    Assets:Crypto:A            2 AAA
    Assets:Crypto:A            1 BTC
    Assets:Crypto:B            3 AAA
    Equity:Opening
`;
    const { total } = await withLedgerJournal(journal, (run) =>
      loadPortfolio(run, ['^Assets'], 'USD')
    );
    expect(total).toEqual(['5 AAA', 'USD 100.00']);
  });
});

describe('a holding too small to show in the base currency (ledger 3.4.1)', () => {
  it('is listed with its amount, and an emptied account is not', async () => {
    const { rows } = await withLedgerJournal(TINY_HOLDING_JOURNAL, (run) =>
      loadPortfolio(run, ['^Assets'], 'BTC')
    );
    expect(rows).toEqual([
      {
        account: 'Assets:Tangem First',
        native: ['BTC 0.91'],
        converted: ['BTC 0.91'],
      },
      {
        account: 'Assets:Tangem Second',
        native: ['USDT 0.00315853'],
        converted: ['BTC 0.00000003'],
      },
    ]);
  });

  it('is the total when it is the only holding', async () => {
    const { total } = await withLedgerJournal(TINY_HOLDING_JOURNAL, (run) =>
      loadPortfolio(run, ['^Assets:Tangem Second'], 'BTC')
    );
    expect(total).toEqual(['BTC 0.00000003']);
  });

  it('is in the CSV export', async () => {
    const rows = await withLedgerJournal(TINY_HOLDING_JOURNAL, (run) =>
      run(holdingsCsvArgs(['^Assets'], 'BTC'))
    ).then(parseHoldingsCsvRows);
    expect(rows).toEqual([
      {
        account: 'Assets:Tangem First',
        quantity: '0.91',
        commodity: 'BTC',
        value: 'BTC 0.91',
      },
      {
        account: 'Assets:Tangem Second',
        quantity: '0.00315853',
        commodity: 'USDT',
        value: 'BTC 0.00000003',
      },
    ]);
  });

  it('keeps its quantity in the CSV when a division left it', async () => {
    const journal = `commodity USD
    format USD 1.00

2026/07/02 Split three ways
    Assets:Third              (USD 10 / 3)
    Equity:Opening

2026/07/03 Spent
    Assets:Third              USD -3.3333333
    Equity:Opening
`;
    const rows = await withLedgerJournal(journal, (run) =>
      run(holdingsCsvArgs(['^Assets'], 'USD'))
    ).then(parseHoldingsCsvRows);
    expect(rows).toEqual([
      {
        account: 'Assets:Third',
        quantity: expect.stringMatching(/^0\.00000003/),
        commodity: 'USD',
        value: 'USD 0.00000003',
      },
    ]);
  });
});

describe('a parent account its sub-account cancels', () => {
  it('is on the page and in the CSV', async () => {
    const journal = `P 2026/07/01 USDT BTC 0.00001

2026/07/02 Opening balances
    Assets:Wallet             USDT -2
    Assets:Wallet:Savings     USDT 2
    Assets:Emptied            USDT 5
    Equity:Opening

2026/07/03 Spent
    Assets:Emptied            USDT -5
    Equity:Opening
`;
    const { page, csv } = await withLedgerJournal(journal, async (run) => ({
      page: await loadPortfolio(run, ['^Assets'], 'BTC'),
      csv: parseHoldingsCsvRows(await run(holdingsCsvArgs(['^Assets'], 'BTC'))),
    }));
    expect(page.rows).toEqual([
      { account: 'Assets:Wallet', native: ['0'], converted: ['0'] },
      {
        account: 'Assets:Wallet:Savings',
        native: ['USDT 2'],
        converted: ['BTC 0.00002000'],
      },
    ]);
    expect(csv).toEqual([
      {
        account: 'Assets:Wallet',
        quantity: '0',
        commodity: 'USDT',
        value: '0',
      },
      {
        account: 'Assets:Wallet:Savings',
        quantity: '2',
        commodity: 'USDT',
        value: 'BTC 0.00002000',
      },
    ]);
  });
});
