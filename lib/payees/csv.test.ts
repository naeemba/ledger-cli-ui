import { describe, it, expect } from 'vitest';
import { payeeRowsToCsv } from './csv';
import type { PayeeRow } from './parse';

const payee = (
  name: string,
  amounts: string[],
  inBaseCurrency = true
): PayeeRow => ({
  payee: name,
  amount: amounts[0],
  otherAmounts: amounts.slice(1),
  inBaseCurrency,
  quantity: 0,
  runningTotal: [],
});

describe('payeeRowsToCsv', () => {
  it('emits only the header row for empty input', () => {
    expect(payeeRowsToCsv([], 'USD')).toBe('payee,amount,currency\n');
  });

  it('emits one row per payee, as ledger rendered the amount', () => {
    expect(
      payeeRowsToCsv(
        [payee('Whole Foods', ['$ 100.00']), payee('Amazon', ['$ 20.50'])],
        'USD'
      )
    ).toBe(
      'payee,amount,currency\nWhole Foods,$ 100.00,USD\nAmazon,$ 20.50,USD\n'
    );
  });

  it('keeps each unconverted amount with its own unit and no currency', () => {
    expect(
      payeeRowsToCsv([payee('Shop', ['3 AAA', '1000 KIRT'], false)], 'KIRT')
    ).toBe('payee,amount,currency\nShop,3 AAA,\nShop,1000 KIRT,\n');
  });

  it('quotes a payee name containing a comma', () => {
    expect(payeeRowsToCsv([payee('Smith, John', ['10 USD'])], 'USD')).toBe(
      'payee,amount,currency\n"Smith, John",10 USD,USD\n'
    );
  });
});
