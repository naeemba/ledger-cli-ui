import { describe, it, expect } from 'vitest';
import type { QuickEntryContext } from './quickEntryKit';
import { settleSpec } from './quickEntryPeopleSpecs';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { formatTransaction } from '@/lib/transactions/schema';

type SettleFields = ReturnType<typeof settleSpec.makeEmpty>;

const ctx: QuickEntryContext = {
  accounts: ['Assets:Crypto:LBank', 'Assets:Cash'],
  defaultCurrency: 'USD',
};

const settle = (patch: Partial<SettleFields>): SettleFields => ({
  ...settleSpec.makeEmpty(ctx),
  date: '2026-12-20',
  payee: 'Settle up',
  ...patch,
});

const journalLine = (fields: SettleFields) =>
  formatTransaction(settleSpec.compile(fields, ctx).toWire('create'));

const balanceOf = (journal: string, account: string) =>
  withLedgerJournal(journal, (ledger) =>
    ledger([
      'balance',
      '--flat',
      '--no-total',
      '--format',
      '%(display_total)\n',
      '--',
      account,
    ])
  );

describe('settle up in another currency clears the debt in its own (ledger 3.4.1)', () => {
  it('you repay an AUD debt in USDT: the payable ends at zero', async () => {
    const journal = [
      '2026/12/05 Bashir paid my subscription',
      '    Expenses:Subscriptions           AUD 300.00',
      '    Liabilities:Payable:Bashir',
      '',
      journalLine(
        settle({
          direction: 'you-paid-them',
          person: 'Bashir',
          amount: '300.00',
          currency: 'AUD',
          paidAmount: '195.00',
          paidCurrency: 'USDT',
          cashAccount: 'Assets:Crypto:LBank',
        })
      ),
      '',
    ].join('\n');

    expect(journal).toContain('AUD 300.00 @@ USDT 195.00');
    // A settled account prints nothing at all; the USDT left the exchange.
    expect(await balanceOf(journal, 'Liabilities:Payable:Bashir')).toBe('');
    expect((await balanceOf(journal, 'Assets:Crypto:LBank')).trim()).toBe(
      'USDT -195.00'
    );
  });

  it('they repay part of a Kirt debt in EUR: the rest stays owed in Kirt', async () => {
    const journal = [
      '2026/12/01 Lent to Sara',
      '    Assets:Receivable:Sara           Kirt 10000',
      '    Assets:Cash',
      '',
      journalLine(
        settle({
          direction: 'they-paid-you',
          person: 'Sara',
          amount: '4000',
          currency: 'Kirt',
          paidAmount: '40.00',
          paidCurrency: 'EUR',
          cashAccount: 'Assets:Cash',
        })
      ),
      '',
    ].join('\n');

    expect((await balanceOf(journal, 'Assets:Receivable:Sara')).trim()).toBe(
      'Kirt 6000'
    );
  });
});

describe('the paid-in-another-currency amount', () => {
  const base = settle({
    person: 'Sara',
    amount: '10',
    currency: 'Kirt',
    cashAccount: 'Assets:Cash',
  });

  it('left blank, settle up stays a single-currency transfer', () => {
    expect(
      settleSpec
        .compile(base, ctx)
        .toWire('create')
        .postings.some((p) => p.cost)
    ).toBe(false);
  });

  it('needs an amount above zero and a currency', () => {
    expect(
      settleSpec.validate({ ...base, paidAmount: '0', paidCurrency: 'EUR' })
    ).toBe('Enter the amount actually paid.');
    expect(
      settleSpec.validate({ ...base, paidAmount: '5', paidCurrency: '' })
    ).toBe('Pick the currency actually paid.');
  });

  it('refuses the debt’s own currency, which would be no exchange at all', () => {
    expect(
      settleSpec.validate({ ...base, paidAmount: '5', paidCurrency: 'Kirt' })
    ).toBe('The paid amount is in the debt’s currency; leave it blank.');
  });
});
