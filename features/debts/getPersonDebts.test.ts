import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getPersonDebts,
  netArgs,
  netForPerson,
  personBalances,
  personRegister,
} from './getPersonDebts';
import {
  parseNet,
  personAccountPatterns,
  personPatterns,
  RECEIVABLE_ROOT,
} from './parse';
import {
  RECORD_SEPARATOR,
  FIELD_SEPARATOR,
  REGISTER_FORMAT,
  parseAccountRegister,
} from '@/features/transactions/row/registerRows';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

const runLedger = vi.hoisted(() => vi.fn());
vi.mock('@/utils/runLedger', () => ({ default: runLedger }));

const useJournal = (journal: string) => {
  runLedger.mockReset();
  runLedger.mockImplementation((args: string[]) =>
    withLedgerJournal(journal, (ledger) => ledger(args))
  );
};

const row = (fields: string[]) =>
  `${RECORD_SEPARATOR}${[...fields, ''].join(FIELD_SEPARATOR)}\n`;

describe('personRegister', () => {
  beforeEach(() => {
    runLedger.mockReset();
    runLedger.mockResolvedValue('');
  });

  it('asks ledger for a base-converted register that keeps revaluation rows', async () => {
    await personRegister('usd', 'Bob');
    const [args] = runLedger.mock.calls[0];

    expect(args[0]).toBe('register');
    // Dropping them would end the list at the last transaction's prices while
    // the page header still shows today's — two debts on one page.
    expect(args).not.toContain('--no-revalued');
    // The reverse() in registerViews only means "newest first" if ledger sorted.
    expect(
      args.slice(args.indexOf('--sort'), args.indexOf('--sort') + 2)
    ).toEqual(['--sort', 'date']);
    expect(args.slice(args.indexOf('-X'), args.indexOf('-X') + 2)).toEqual([
      '-X',
      'usd',
    ]);
    // Everything after `--` is a pattern, so a person name can't be a flag.
    const patterns = args.slice(args.indexOf('--') + 1);
    expect(patterns).toEqual([
      '^Assets:Receivable:Bob$',
      '^Assets:Receivable:Bob:',
      '^Liabilities:Payable:Bob$',
      '^Liabilities:Payable:Bob:',
    ]);
  });

  it('returns the rows newest first', async () => {
    runLedger.mockResolvedValue(
      row(['2026-01-10', 'Lunch loan', '$ 30.00', '$ 30.00']) +
        row(['2026-05-10', 'Bob paid rent', '$ -22.00', '$ 8.00'])
    );
    const views = await personRegister('usd', 'Bob');
    expect(views.map((view) => view.date)).toEqual([
      '2026-05-10',
      '2026-01-10',
    ]);
  });

  it('greys out the revaluation rows ledger adds itself', async () => {
    runLedger.mockResolvedValue(
      row(['2026-01-10', 'Lunch loan', '$ 30.00', '$ 30.00']) +
        row(['2026-07-01', 'Commodities revalued', '$ 15.00', '$ 45.00'])
    );
    const views = await personRegister('usd', 'Bob');
    expect(views.map((view) => view.generated)).toEqual([true, undefined]);
  });

  it('refuses an unsafe person name without shelling out', async () => {
    expect(await personRegister('usd', '--version')).toEqual([]);
    expect(runLedger).not.toHaveBeenCalled();
  });

  it('lists a loan that rounds to zero in the base, and not a posting of nothing (ledger 3.4.1)', async () => {
    useJournal(`${TINY_HOLDING_JOURNAL}
2026/07/04 Lent Nima
    Assets:Receivable:Nima    USDT 0.00315853
    Assets:Cash

2026/07/05 Nothing lent
    Assets:Receivable:Nima    USDT 0
    Assets:Cash               USDT 0
`);
    const views = await personRegister('BTC', 'Nima');
    expect(
      views.map(({ payee, amount, runningTotal }) => [
        payee,
        amount,
        runningTotal,
      ])
    ).toEqual([['Lent Nima', 'BTC 0.00000003', 'BTC 0.00000003']]);
  });
});

// Bob is lent $30, then EUR 10; EUR moves 1.00 -> 1.50 -> 3.00, the last move
// dated AFTER his final transaction (the price fetcher writes one on every
// run). The page header takes today's value, the list takes each row's own
// date — so without ledger's revaluation rows the two disagree by $15.
const JOURNAL = [
  'P 2026/01/01 EUR $1.00',
  'P 2026/04/01 EUR $1.50',
  'P 2026/07/01 EUR $3.00',
  '',
  '2026/01/10 Lunch loan',
  '    Assets:Receivable:Bob        $ 30.00',
  '    Assets:Checking',
  '',
  '2026/03/10 Euro loan to Bob',
  '    Assets:Receivable:Bob        EUR 10.00',
  '    Assets:Checking',
  '',
  '2026/05/10 Bob paid rent for me',
  '    Expenses:Rent                $ 22.00',
  '    Assets:Receivable:Bob',
  '',
].join('\n');

describe('ledger 3.4.1: the list total and the header net agree', () => {
  const patterns = ['--', ...personAccountPatterns(RECEIVABLE_ROOT, 'Bob')];

  it('ends the register on the same figure the collapsed net reports', () =>
    withLedgerJournal(JOURNAL, async (ledger) => {
      const rows = parseAccountRegister(
        await ledger([
          'register',
          '--format',
          REGISTER_FORMAT,
          '--sort',
          'date',
          '-X',
          '$',
          ...patterns,
        ])
      );
      const net = parseNet(
        await ledger(
          netArgs('$', personAccountPatterns(RECEIVABLE_ROOT, 'Bob'))
        )
      );

      expect(net?.amount).toBe('$ 38.00');
      expect(rows.at(-1)?.runningTotal).toBe(net?.amount);
      expect(rows.at(-1)?.payee).toBe('Commodities revalued');
    }));

  it('drifts by the price move once --no-revalued hides those rows', () =>
    withLedgerJournal(JOURNAL, async (ledger) => {
      const rows = parseAccountRegister(
        // `--exchange` implies `--revalued`, so the flag only bites after -X.
        await ledger([
          'register',
          '--format',
          REGISTER_FORMAT,
          '--sort',
          'date',
          '-X',
          '$',
          '--no-revalued',
          ...patterns,
        ])
      );
      // Why personRegister must not pass --no-revalued: $23.00 under a $38.00
      // header.
      expect(rows.at(-1)?.runningTotal).toBe('$ 23.00');
    }));
});

// Fred's debt was booked in USD and his repayment in Kirt, as two unrelated
// single-currency entries — the case the Debts page has to show per currency.
const TWO_CURRENCIES = [
  '2026/01/10 Fred paid my bill',
  '    Expenses:Bills               USD 1875',
  '    Liabilities:Payable:Fred',
  '',
  '2026/02/10 Repaid Fred in Toman',
  '    Assets:Receivable:Fred       Kirt 6758',
  '    Assets:Cash',
  '',
  '2026/03/01 Bashir paid my subscription',
  '    Expenses:Subscriptions       AUD 300.00',
  '    Liabilities:Payable:Bashir',
  '',
  '2026/03/20 Settle up with Bashir',
  '    Liabilities:Payable:Bashir   AUD 300.00 @@ USDT 195.00',
  '    Assets:Crypto:LBank          USDT -195.00',
  '',
  // A partial "you paid them back" repayment books a lot on Sam's payable.
  '2026/03/01 Sam paid my subscription',
  '    Expenses:Subscriptions       AUD 300.00',
  '    Liabilities:Payable:Sam',
  '',
  '2026/03/20 Settle up with Sam',
  '    Liabilities:Payable:Sam      AUD 100.00 @@ USDT 65.00',
  '    Assets:Crypto:LBank          USDT -65.00',
  '',
  '2026/03/21 Sam paid again',
  '    Expenses:Subscriptions       AUD 50.00',
  '    Liabilities:Payable:Sam',
  '',
].join('\n');

describe('personBalances (ledger 3.4.1)', () => {
  beforeEach(() => {
    runLedger.mockReset();
    // Same default order runLedger gives every caller that does not opt out.
    runLedger.mockImplementation((args: string[]) =>
      withLedgerJournal(TWO_CURRENCIES, (ledger) =>
        ledger(['--sort', '-date', ...args])
      )
    );
  });

  it('reports each currency a person holds, unconverted', async () => {
    expect(await personBalances('Fred')).toEqual([
      {
        quantity: 6758,
        commodity: 'Kirt',
        amount: 'Kirt 6758',
        magnitude: '6758',
        direction: 'owes-you',
      },
      {
        quantity: -1875,
        commodity: 'USD',
        amount: 'USD 1875',
        magnitude: '1875',
        direction: 'you-owe',
      },
    ]);
  });

  it('a debt settled in another currency holds nothing', async () => {
    expect(await personBalances('Bashir')).toEqual([]);
    expect(await netForPerson('USD', 'Bashir')).toBeNull();
  });

  it('nets a partial repayment lot instead of adding it to the debt', async () => {
    expect(await personBalances('Sam')).toEqual([
      {
        quantity: -250,
        commodity: 'AUD',
        amount: 'AUD 250.00',
        magnitude: '250',
        direction: 'you-owe',
      },
    ]);
  });
});

// Fred's Kirt was lent before Kirt had any price, so a register row dated then
// cannot value it; Gita's GBP has no price at all, beside her USD.
const PRICED_LATE = [
  '2026/10/20 Lent Fred Kirt',
  '    Assets:Receivable:Fred       Kirt 6758',
  '    Assets:Cash',
  '',
  '2026/10/25 Fred lent me',
  '    Assets:Receivable:Fred       USD -1875.00',
  '    Assets:Bank',
  '',
  '2026/10/26 Lunch for Alice',
  '    Assets:Receivable:Alice      USD 30.00',
  '    Assets:Bank',
  '',
  '2026/10/27 Gita covered a ticket',
  '    Expenses:Travel              GBP 20.00',
  '    Liabilities:Payable:Gita',
  '',
  '2026/10/28 Gita covered lunch',
  '    Expenses:Food                USD 10.00',
  '    Liabilities:Payable:Gita',
  '',
  // Hana's debt is all GBP: `-X` passes it through instead of throwing.
  '2026/10/29 Hana covered a cab',
  '    Expenses:Travel              GBP 15.00',
  '    Liabilities:Payable:Hana',
  '',
  'P 2026/11/01 Kirt 0.0000102 USD',
  '',
].join('\n');

describe('getPersonDebts with a commodity priced late or never (ledger 3.4.1)', () => {
  beforeEach(() => {
    runLedger.mockReset();
    // runLedger's own default: `--sort -date` unless the caller opts out.
    runLedger.mockImplementation(
      (args: string[], options?: { sortByDate?: boolean }) =>
        withLedgerJournal(PRICED_LATE, (ledger) =>
          ledger([
            ...((options?.sortByDate ?? true) ? ['--sort', '-date'] : []),
            ...args,
          ])
        )
    );
  });

  it('nets a person at the latest price, as `balance -X` does', async () => {
    const debts = await getPersonDebts('USD');
    const fred = debts.find((debt) => debt.person === 'Fred');
    const balance = await withLedgerJournal(PRICED_LATE, (ledger) =>
      ledger([
        'balance',
        '-X',
        'USD',
        '--format',
        '%(abs(scrub(display_total)))',
        '--',
        ...personPatterns('Fred'),
      ])
    );

    expect(fred).toMatchObject({
      amount: 'USD 1874.93',
      direction: 'you-owe',
    });
    expect(fred && 'amount' in fred && fred.amount).toBe(balance.trim());
    expect(fred?.balances.map((amount) => amount.amount)).toEqual([
      'Kirt 6758',
      'USD 1875.00',
    ]);
  });

  it('keeps everyone else when one person cannot be converted', async () => {
    expect(await getPersonDebts('USD')).toEqual([
      expect.objectContaining({ person: 'Alice', amount: 'USD 30.00' }),
      expect.objectContaining({ person: 'Fred', amount: 'USD 1874.93' }),
      {
        person: 'Gita',
        noNet: 'unconverted',
        balances: [
          {
            quantity: -20,
            commodity: 'GBP',
            amount: 'GBP 20.00',
            magnitude: '20',
            direction: 'you-owe',
          },
          {
            quantity: -10,
            commodity: 'USD',
            amount: 'USD 10.00',
            magnitude: '10',
            direction: 'you-owe',
          },
        ],
      },
      {
        person: 'Hana',
        noNet: 'unconverted',
        balances: [
          {
            quantity: -15,
            commodity: 'GBP',
            amount: 'GBP 15.00',
            magnitude: '15',
            direction: 'you-owe',
          },
        ],
      },
    ]);
  });
});

// ledger's own idiom: amounts booked in `$` under the default base `USD`.
const DOLLAR_SIGN = [
  '2026/10/26 Alex covered lunch',
  '    Expenses:Food                $ 30.00',
  '    Liabilities:Payable:Alex',
  '',
].join('\n');

describe('getPersonDebts with `$` under a USD base (ledger 3.4.1)', () => {
  beforeEach(() => useJournal(DOLLAR_SIGN));

  it('reads a `$` net as already in USD', async () => {
    expect(await getPersonDebts('USD')).toEqual([
      expect.objectContaining({
        person: 'Alex',
        amount: '$ 30.00',
        direction: 'you-owe',
      }),
    ]);
  });
});

// Dana is USD 0.00333333 short of square, which USD shows as 0.00. Exact is
// square, and so is Casey, whose last posting is itself too small to show.
const LEFTOVER = [
  'commodity USD',
  '    format USD 1,000.00',
  '',
  '2026/01/01 Lent Dana',
  '    Assets:Receivable:Dana       USD 10.00',
  '    Assets:Cash',
  '',
  '2026/01/02 Dana paid a third back',
  '    Assets:Receivable:Dana       (USD -29.99 / 3)',
  '    Assets:Cash',
  '',
  '2026/01/03 Lent Exact',
  '    Assets:Receivable:Exact      USD 10.00',
  '    Assets:Cash',
  '',
  '2026/01/04 Exact paid it back',
  '    Assets:Receivable:Exact      USD -10.00',
  '    Assets:Cash',
  '',
  '2026/01/05 Lent Casey',
  '    Assets:Receivable:Casey      USD 10.00',
  '    Assets:Cash',
  '',
  '2026/01/06 Casey paid a third back',
  '    Assets:Receivable:Casey      (USD -29.99 / 3)',
  '    Assets:Cash',
  '',
  '2026/01/07 Casey cleared the leftover',
  '    Assets:Receivable:Casey      (USD -0.01 / 3)',
  '    Assets:Cash',
  '',
].join('\n');

describe('a leftover too small to show at its precision (ledger 3.4.1)', () => {
  beforeEach(() => useJournal(LEFTOVER));

  it('shows its digits, never a debt of 0.00', async () => {
    const leftover = {
      commodity: 'USD',
      amount: 'USD 0.00333333',
      direction: 'owes-you',
    };
    expect(await netForPerson('USD', 'Dana')).toEqual({
      ...leftover,
      person: 'Dana',
      // Settle up fills in what USD can hold, which is nothing.
      balances: [{ ...leftover, quantity: 0.00333333, magnitude: '0' }],
    });
  });

  it("lists that person as their own page shows them, and no one who's settled", async () => {
    expect(await getPersonDebts('USD')).toEqual([
      await netForPerson('USD', 'Dana'),
    ]);
  });

  it('reads a full repayment as settled', async () => {
    expect(await personBalances('Exact')).toEqual([]);
    expect(await netForPerson('USD', 'Exact')).toBeNull();
  });

  it('reads a debt cleared by a posting too small to show as settled', async () => {
    expect(await personBalances('Casey')).toEqual([]);
    expect(await netForPerson('USD', 'Casey')).toBeNull();
  });
});

// Nothing is booked in USD, so ledger has no amount to learn its cents from.
const NOTHING_IN_BASE = [
  'P 2026/01/01 USD 100000 KIRT',
  '',
  '2026/01/10 Lent Nima',
  '    Assets:Receivable:Nima       KIRT 149,000',
  '    Assets:Cash',
  '',
].join('\n');

describe('a base currency nothing is booked in (ledger 3.4.1)', () => {
  it('shows a converted net with the cents of the base', async () => {
    useJournal(NOTHING_IN_BASE);
    expect(await getPersonDebts('USD')).toEqual([
      expect.objectContaining({ person: 'Nima', amount: 'USD 1.49' }),
    ]);
  });

  it('shows a debt worth next to nothing in the base', async () => {
    useJournal(
      [
        'P 2026/07/01 BTC 12000000000 KIRT',
        '',
        '2026/07/02 Bought coins',
        '    Assets:Wallet                BTC 1.00',
        '    Equity:Opening',
        '',
        '2026/07/03 Lent Nima',
        '    Assets:Receivable:Nima       KIRT 40',
        '    Assets:Cash',
        '',
      ].join('\n')
    );
    expect(await getPersonDebts('BTC')).toEqual([
      expect.objectContaining({
        person: 'Nima',
        amount: 'BTC 0.0000000033333333',
      }),
    ]);
  });
});

// At a whole-number price ledger converts with no decimals, so `quantity()` of
// Nima's USD 0.40 is 0. Omid's two currencies convert to exactly zero.
const ONLY_KIRT = [
  'P 2026/01/01 USD 100000 KIRT',
  '',
  '2026/01/10 Lent Nima',
  '    Assets:Receivable:Nima       KIRT 40,000',
  '    Assets:Cash',
  '',
].join('\n');
const WHOLE_NUMBER_PRICE = [
  ONLY_KIRT,
  '2026/01/11 Reza covered a cab',
  '    Expenses:Travel              KIRT 40,000',
  '    Liabilities:Payable:Reza',
  '',
  '2026/01/12 Lent Tara',
  '    Assets:Receivable:Tara       KIRT 100',
  '    Assets:Cash',
  '',
  '2026/01/13 Lent Omid Kirt',
  '    Assets:Receivable:Omid       KIRT 100,000',
  '    Assets:Cash',
  '',
  '2026/01/14 Omid lent me',
  '    Assets:Receivable:Omid       USD -1.00',
  '    Assets:Cash',
  '',
  '2026/01/15 Lent Sima',
  '    Assets:Receivable:Sima       KIRT 40,000',
  '    Assets:Cash',
  '',
  '2026/01/16 Sima paid it back',
  '    Assets:Receivable:Sima       KIRT -40,000',
  '    Assets:Cash',
  '',
].join('\n');

describe('a debt that is next to nothing in the base currency (ledger 3.4.1)', () => {
  const nima = {
    person: 'Nima',
    commodity: 'USD',
    amount: 'USD 0.40',
    direction: 'owes-you',
    balances: [
      expect.objectContaining({ amount: 'KIRT 40,000', direction: 'owes-you' }),
    ],
  };
  const omid = {
    person: 'Omid',
    noNet: 'cancels-out',
    balances: [
      expect.objectContaining({
        amount: 'KIRT 100,000',
        direction: 'owes-you',
      }),
      expect.objectContaining({ amount: 'USD 1.00', direction: 'you-owe' }),
    ],
  };

  beforeEach(() => useJournal(WHOLE_NUMBER_PRICE));

  it('keeps everyone with an open currency on the list, and only them', async () => {
    expect(await getPersonDebts('USD')).toEqual([
      nima,
      omid,
      expect.objectContaining({
        person: 'Reza',
        amount: 'USD 0.40',
        direction: 'you-owe',
      }),
      expect.objectContaining({ person: 'Tara', amount: 'USD 0.001' }),
    ]);
  });

  it("stays open on the person's page", async () => {
    expect(await netForPerson('USD', 'Nima')).toEqual(nima);
    expect(await netForPerson('USD', 'Omid')).toEqual(omid);
    expect(await netForPerson('USD', 'Sima')).toBeNull();
  });

  it('shows the digits when the journal books nothing in the base', async () => {
    useJournal(ONLY_KIRT);
    expect(await getPersonDebts('USD')).toEqual([
      expect.objectContaining({ person: 'Nima', amount: 'USD 0.40' }),
    ]);
  });

  it('lists a holding its own format shows as zero but the base does not', async () => {
    useJournal(
      [
        'commodity BTC',
        '    format BTC 1.00',
        '',
        'P 2026/01/01 BTC 100000 USD',
        '',
        '2026/01/10 Lent Kian',
        '    Assets:Receivable:Kian       BTC 0.001',
        '    Assets:Cash',
        '',
      ].join('\n')
    );
    expect(await getPersonDebts('USD')).toEqual([
      expect.objectContaining({
        person: 'Kian',
        balances: [expect.objectContaining({ amount: 'BTC 0.001' })],
      }),
    ]);
  });
});
