import { describe, expect, it } from 'vitest';
import { exchangeFormat } from './exchangeFormat';
import { valuedAtEndOf } from '@/lib/ledger/valuation';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

describe('exchangeFormat', () => {
  it.each([
    [['bal', '-X', 'USD'], 'USD 1000.00'],
    [['bal', '--exchange', 'USD'], 'USD 1000.00'],
    [['bal', '--exchange=USD'], 'USD 1000.00'],
    [['bal', ...valuedAtEndOf('USD')], 'USD 1000.00'],
    [['bal', '-X', '$'], '$1000.00'],
    [['bal', '-X', 'AU$'], 'AU$1000.00'],
    [['bal', '-X', 'JPY'], 'JPY 1000'],
    [['bal', '-X', 'KWD'], 'KWD 1000.000'],
    [['bal', '-X', 'BTC'], 'BTC 1000.00000000'],
  ])('gives the target of %j its own decimals', (args, sample) => {
    expect(exchangeFormat(args)).toContain(`\n    format ${sample}\n`);
  });

  it.each([
    [['bal']],
    [['bal', '-X']],
    [['bal', '-X', 'KIRT']],
    // The console takes any quoted value; none may reach ledger as a directive.
    [['bal', '-X', 'USD\ninclude /etc/passwd']],
    [['bal', '-X', 'include /etc/passwd\nUS$']],
    [['bal', '--display-total', 'market(1, now, "USD\ninclude x")']],
  ])('writes nothing for %j', (args) => {
    expect(exchangeFormat(args)).toBeNull();
  });
});

const KIRT_LOAN = `P 2026/01/01 USD 100000 KIRT

2026/01/10 Lent Nima
    Assets:Receivable:Nima       KIRT 149,000
    Assets:Cash
`;

const nima = (journal: string) =>
  withLedgerJournal(journal, async (ledger) =>
    (
      await ledger([
        'balance',
        '-X',
        'USD',
        '--format',
        '%(scrub(display_total))',
        'Nima',
      ])
    ).trim()
  );

const booked = (amount: string) => `
2026/01/11 Opening
    Assets:Bank                  ${amount}
    Equity:Opening
`;

describe('a conversion to a currency (ledger 3.4.1)', () => {
  it.each([
    ['nothing is booked in it', '', 'USD 1.49'],
    ['only whole amounts are booked in it', booked('USD 5'), 'USD 1.49'],
    ['the journal books more decimals', booked('USD 5.123'), 'USD 1.490'],
    ['the journal writes the symbol last', booked('5.10 USD'), '1.49 USD'],
    [
      'the journal declares fewer decimals',
      'commodity USD\n    format USD 1,000.0\n',
      'USD 1.5',
    ],
  ])('shows its decimals when %s', async (_case, extra, shown) => {
    expect(await nima(`${extra}\n${KIRT_LOAN}`)).toBe(shown);
  });

  it.each([
    ['$5', '$1.49'],
    ['$ 5', '$ 1.49'],
    ['5 $', '1.49 $'],
  ])('keeps the spacing of a journal that writes %s', async (amount, shown) => {
    const journal = `${KIRT_LOAN.replace('USD', () => '$')}${booked(amount)}`;
    const net = await withLedgerJournal(journal, (ledger) =>
      ledger(['balance', '-X', '$', '--format', '%T', 'Nima'])
    );
    expect(net).toBe(shown);
  });

  it('adds no thousands separators to a journal that writes none', async () => {
    const journal = `${KIRT_LOAN}${booked('USD 1234567.50')}`;
    const bank = await withLedgerJournal(journal, (ledger) =>
      ledger(['balance', '-X', 'USD', '--format', '%T', 'Bank'])
    );
    expect(bank).toBe('USD 1234567.50');
  });
});

describe('a journal that writes 1.234,56 (ledger 3.4.1)', () => {
  it('keeps its decimal comma', async () => {
    const journal = `P 2026/01/01 EUR 100000 KIRT
${booked('EUR 1.234,56')}
2026/01/12 Lent Nima
    Assets:Receivable:Nima       KIRT 149000
    Assets:Cash
`;
    const net = await withLedgerJournal(journal, (ledger) =>
      ledger(['balance', '-X', 'EUR', '--format', '%T', 'Nima'])
    );
    expect(net).toBe('EUR 1,49');
  });

  // `1000.000` reads as a thousands mark, which such a journal does not refuse.
  it.each([
    ['TND 1234,50', 'TND 1234,500', 'TND 1,496'],
    ['TND 1234.50', 'TND 1234.500', 'TND 1.496'],
  ])(
    'keeps the mark of %s in a currency with three decimals',
    async (amount, bank, net) => {
      const journal = `P 2026/01/01 TND 100000 KIRT
${booked(amount)}
2026/01/12 Lent Nima
    Assets:Receivable:Nima       KIRT 149567
    Assets:Cash
`;
      const shown = (account: string) =>
        withLedgerJournal(journal, (ledger) =>
          ledger(['balance', '-X', 'TND', '--format', '%T', account])
        );
      expect(await shown('Bank')).toBe(bank);
      expect(await shown('Nima')).toBe(net);
    }
  );
});
