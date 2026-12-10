import { describe, expect, it } from 'vitest';
import { monthlyRegisterArgs, parseMonthlyRegister } from './monthlyRegister';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

// EUR, BTC and KIRT are priced in USD; AU$ (typed as AUD) is not.
const JOURNAL = `P 2026/01/01 EUR 2 USD
P 2026/01/01 BTC 30000 USD
P 2026/01/01 KIRT 1 USD
${SEVERAL_COMMODITIES_JOURNAL}
2026-02-03 Lunch
    Expenses:Food          10 USD
    Assets:Bank
`;

const monthsOf = (account: string) =>
  withLedgerJournal(JOURNAL, async (run) =>
    parseMonthlyRegister(
      // runLedger adds `--sort -date` by default.
      await run([...monthlyRegisterArgs(account, 'USD'), '--sort', '-date'])
    )
  );

describe('monthly register', () => {
  it('keeps a currency ledger has no price for, on a month not in base', async () => {
    // January: 1000 USD + 500 EUR + 9995 KIRT = 11995 USD, and 300 AU$.
    expect(await monthsOf('Assets:Bank')).toEqual([
      {
        month: '2026/01/01',
        lines: ['300 AU$', '11995 USD'],
        inBaseCurrency: false,
      },
      { month: '2026/02/01', lines: ['-10 USD'], inBaseCurrency: true },
    ]);
  });

  it('converts a month held only in priced commodities', async () => {
    expect(await monthsOf('Assets:Wallet')).toEqual([
      { month: '2026/01/01', lines: ['60000 USD'], inBaseCurrency: true },
    ]);
  });
});
