import { describe, it, expect } from 'vitest';
import {
  extractTotal,
  mergePortfolio,
  parseHoldingsCsvRows,
} from './parsePortfolio';

describe('parseHoldingsCsvRows', () => {
  it('returns one row per account and commodity, skipping group headings', () => {
    const stdout =
      'BTC\nAssets:Crypto|0.09|BTC|USD 4000\n\nDAI\n' +
      'Assets:Crypto|0.5|DAI|USD 0.5\nAssets:Wallet|2|DAI|USD 2\n';
    expect(parseHoldingsCsvRows(stdout)).toEqual([
      {
        account: 'Assets:Crypto',
        quantity: '0.09',
        commodity: 'BTC',
        value: 'USD 4000',
      },
      {
        account: 'Assets:Crypto',
        quantity: '0.5',
        commodity: 'DAI',
        value: 'USD 0.5',
      },
      {
        account: 'Assets:Wallet',
        quantity: '2',
        commodity: 'DAI',
        value: 'USD 2',
      },
    ]);
  });

  it('skips lines missing any column', () => {
    expect(
      parseHoldingsCsvRows('Assets:Broker|10|AAPL\nA|1|USD|9 USD\n')
    ).toEqual([
      { account: 'A', quantity: '1', commodity: 'USD', value: '9 USD' },
    ]);
  });
});

describe('mergePortfolio', () => {
  it('joins native and converted by account', () => {
    const native =
      'Assets:Investments:AAPL|10 AAPL\nAssets:Investments:BTC|0.5 BTC\n';
    const converted =
      'Assets:Investments:AAPL|USD 2000\nAssets:Investments:BTC|USD 30000\n';
    expect(mergePortfolio(native, converted)).toEqual([
      {
        account: 'Assets:Investments:AAPL',
        native: ['10 AAPL'],
        converted: ['USD 2000'],
      },
      {
        account: 'Assets:Investments:BTC',
        native: ['0.5 BTC'],
        converted: ['USD 30000'],
      },
    ]);
  });

  it('keeps every commodity of an account holding several', () => {
    // Ledger prints the first beside the account, the rest on lines of
    // their own; the unpriced XYZ stays unconverted.
    const native = 'Assets:Crypto|0.5 DAI\n3 POL\n2 XYZ\nAssets:Gold|1 XAU\n';
    const converted = 'Assets:Crypto|USD 61\n2 XYZ\nAssets:Gold|USD 90\n';
    expect(mergePortfolio(native, converted)).toEqual([
      {
        account: 'Assets:Crypto',
        native: ['0.5 DAI', '3 POL', '2 XYZ'],
        converted: ['USD 61', '2 XYZ'],
      },
      { account: 'Assets:Gold', native: ['1 XAU'], converted: ['USD 90'] },
    ]);
  });

  it('leaves converted empty when ledger printed no row for the account', () => {
    expect(
      mergePortfolio('Assets:Investments:OBSCURE|5 OBSCURE\n', '')
    ).toEqual([
      {
        account: 'Assets:Investments:OBSCURE',
        native: ['5 OBSCURE'],
        converted: [],
      },
    ]);
  });

  it('preserves native order, not converted', () => {
    const native = 'B|1 X\nA|1 Y\n';
    const converted = 'A|USD 10\nB|USD 20\n';
    const rows = mergePortfolio(native, converted);
    expect(rows.map((r) => r.account)).toEqual(['B', 'A']);
  });
});

describe('extractTotal', () => {
  it('returns the amount from the account-anchored --depth 1 row', () => {
    // `--depth 1` collapses the subtree to a single account row.
    expect(extractTotal('Assets|$ 31,500.00\n')).toEqual(['$ 31,500.00']);
  });

  it('keeps every line, whichever commodity ledger sorts first', () => {
    // Ledger orders the lines by commodity name, so an unpriced holding can
    // sit on the account row and the converted sum on the line below.
    const stdout = 'Assets|5 AAA\nUSD100\n';
    expect(extractTotal(stdout)).toEqual(['5 AAA', 'USD100']);
  });

  it('returns nothing for empty stdout', () => {
    expect(extractTotal('')).toEqual([]);
  });

  it('falls back to the native amount when nothing is priced', () => {
    // Only an unconvertible commodity remains; ledger puts it on the account
    // row, so that is what shows (better than the old last-line heuristic).
    expect(extractTotal('Assets|100 XYZ\n')).toEqual(['100 XYZ']);
  });
});
