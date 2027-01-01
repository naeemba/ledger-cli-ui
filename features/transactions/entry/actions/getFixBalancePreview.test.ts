import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  onTestFinished,
} from 'vitest';
import {
  getFixBalancePreview,
  type FixBalancePreviewResult,
} from './getFixBalancePreview';
import { insertInDateOrder, replaceInDateOrder } from '@/lib/journal/dateOrder';
import { withUserLock } from '@/lib/journal/mutex';
import { JournalRepository } from '@/lib/journal/repository';
import { formatTransaction } from '@/lib/transactions/schema';
import { execHermeticLedger } from '@/utils/hermeticLedger';
import { redirect } from 'next/navigation';
import { setTimeout as sleep } from 'timers/promises';

const requireUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/require-user', () => ({ requireUser }));

const repository = vi.hoisted(() => ({
  current: undefined as unknown as JournalRepository,
}));
vi.mock('@/lib/journal', () => ({
  get journalRepository() {
    return repository.current;
  },
}));

const FIX = '01ARZ3NDEKTSV4RRFFQ69G5FAB';
const fixed = (date: string, target: string, uid = FIX) =>
  formatTransaction({
    date,
    payee: 'Balance adjustment',
    status: 'none',
    note: '',
    uid,
    postings: [
      {
        account: 'Assets:Wallet',
        amount: '',
        currency: '',
        assertion: { amount: target, currency: 'USDT' },
      },
      { account: 'Equity:Adjustments', amount: '', currency: '' },
    ],
  });

const OPENING = `2026/01/01 Open
    Assets:Wallet          97.00 USDT
    Assets:Wallet:Saver     5.00 USDT
    (Assets:Wallet)         7.00 USDT
    Equity:Opening
`;
const SPENT = `2026/02/03 Spend
    Expenses:Food          30.00 USDT
    Assets:Wallet
`;

describe('getFixBalancePreview', () => {
  let directory: string;
  let main: string;

  beforeEach(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'fix-preview-'));
    main = path.join(directory, 'main.ledger');
    requireUser.mockReset().mockResolvedValue({ id: 'someone' });
    const layout = {
      dir: directory,
      mainFile: 'main.ledger',
      mainPath: main,
      priceDbPath: null,
      userPriceDbPath: null,
    };
    // Only the files are real: the layout normally comes from the database.
    repository.current = new JournalRepository(null as never);
    repository.current.getLayout = async () => layout;
    repository.current.pullAndResolveLayout = async () => ({
      fingerprint: '',
      layout,
    });
  });
  afterEach(() => fs.rm(directory, { recursive: true, force: true }));

  const write = async (files: Record<string, string>) => {
    for (const [name, text] of Object.entries(files))
      await fs.writeFile(path.join(directory, name), text);
  };
  const preview = (date: string, targetAmount: string, editedUid?: string) =>
    getFixBalancePreview({
      account: 'Assets:Wallet',
      targetAmount,
      targetCurrency: 'USDT',
      date,
      editedUid,
    });
  /** What ledger books on the wallet for the fix, once the journal is saved. */
  const booked = async () => {
    const { stdout } = await execHermeticLedger({ mainPath: main }, [
      'register',
      '--limit',
      `account == "Assets:Wallet" and note =~ /${FIX}/`,
      '--format',
      '%(amount)\n',
    ]);
    return stdout.trim();
  };
  const figures = (result: FixBalancePreviewResult) =>
    result && result !== 'failed'
      ? { before: result.before, adjustment: result.adjustment }
      : result;

  it('previews what a saved fix books when money was spent after it', async () => {
    await write({
      'main.ledger': [OPENING, fixed('2026-01-03', '100'), '', SPENT].join(
        '\n'
      ),
    });
    expect(figures(await preview('2026-01-03', '100', FIX))).toEqual({
      before: ['97.00 USDT'],
      adjustment: '3.00 USDT',
    });
    expect(await booked()).toBe('3.00 USDT');
  });

  it('previews a new backdated fix against the balance at its place', async () => {
    const journal = [OPENING, SPENT].join('\n');
    await write({ 'main.ledger': journal });
    const result = await preview('2026-01-03', '100');
    expect(figures(result)).toEqual({
      before: ['97.00 USDT'],
      adjustment: '3.00 USDT',
    });
    await write({
      'main.ledger': insertInDateOrder(
        journal,
        '2026-01-03',
        fixed('2026-01-03', '100')
      ),
    });
    expect(await booked()).toBe('3.00 USDT');
  });

  it('goes by place, not date, when a same-day entry follows the fix', async () => {
    const sameDay = SPENT.replace('2026/02/03', '2026/01/03');
    await write({
      'main.ledger': [OPENING, fixed('2026-01-03', '100'), '', sameDay].join(
        '\n'
      ),
    });
    expect(figures(await preview('2026-01-03', '100', FIX))).toEqual({
      before: ['97.00 USDT'],
      adjustment: '3.00 USDT',
    });
    expect(await booked()).toBe('3.00 USDT');
  });

  it('leaves out an older entry that sits below the fix', async () => {
    const older = SPENT.replace('2026/02/03', '2026/01/02');
    await write({
      'main.ledger': [OPENING, fixed('2026-01-03', '100'), '', older].join(
        '\n'
      ),
    });
    expect(figures(await preview('2026-01-03', '100', FIX))).toMatchObject({
      adjustment: '3.00 USDT',
    });
    expect(await booked()).toBe('3.00 USDT');
  });

  it('follows a saved fix to the place its new date gives it', async () => {
    const journal = [OPENING, fixed('2026-01-03', '100'), '', SPENT].join('\n');
    await write({ 'main.ledger': journal });
    expect(figures(await preview('2026-03-01', '100', FIX))).toEqual({
      before: ['67.00 USDT'],
      adjustment: '33.00 USDT',
    });
    const entry = (await repository.current.find('someone', FIX))!;
    await write({
      'main.ledger': replaceInDateOrder(
        journal,
        entry,
        '2026-03-01',
        fixed('2026-03-01', '100')
      ),
    });
    expect(await booked()).toBe('33.00 USDT');
  });

  it('reads a fix in an included file up to its place there', async () => {
    await write({
      'main.ledger': `${OPENING}\ninclude ./year.ledger\n\n${SPENT}`,
      'year.ledger': `include early.ledger\n\n${fixed('2026-01-03', '100')}\n\n${SPENT}`,
      'early.ledger': SPENT.replace('30.00', '1.00'),
    });
    expect(figures(await preview('2026-01-03', '100', FIX))).toEqual({
      before: ['96.00 USDT'],
      adjustment: '4.00 USDT',
    });
    expect(await booked()).toBe('4.00 USDT');
  });

  it('reads an include whose name holds a carriage return', async () => {
    await write({
      'main.ledger': `include odd\rname.ledger\n\n${SPENT}`,
      'odd\rname.ledger': OPENING,
    });
    expect(figures(await preview('2026-01-03', '100'))).toMatchObject({
      adjustment: '3.00 USDT',
    });
  });

  it('finds the entry past an include that is a pattern', async () => {
    await write({
      'main.ledger': '!include opening.*.ledger\ninclude year.ledger\n',
      'opening.1.ledger': OPENING,
      'year.ledger': fixed('2026-01-03', '100'),
    });
    expect(figures(await preview('2026-01-03', '100', FIX))).toEqual({
      before: ['97.00 USDT'],
      adjustment: '3.00 USDT',
    });
    expect(await booked()).toBe('3.00 USDT');
  });

  it('holds back a write that would hide a refused journal from the guard', async () => {
    const outside = `${directory}-outside.ledger`;
    onTestFinished(() => fs.rm(outside, { force: true }));
    await fs.writeFile(outside, OPENING);
    await write({ 'main.ledger': `include ${outside}\n` });

    const { readFile } = repository.current;
    let queued: Promise<void> | undefined;
    vi.spyOn(repository.current, 'readFile').mockImplementationOnce(
      async (file) => {
        const text = await readFile.call(repository.current, file);
        queued = withUserLock('someone', () =>
          write({ 'main.ledger': OPENING })
        );
        // Time for the write to land if nothing holds it back; waiting for it
        // alone would never end while the preview holds the lock.
        await Promise.race([queued, sleep(200)]);
        return text;
      }
    );
    expect(await preview('2026-01-03', '100')).toBe('failed');

    await queued;
    expect(figures(await preview('2026-01-03', '100'))).toMatchObject({
      before: ['97.00 USDT'],
    });
  });

  it('ends its search when files include each other', async () => {
    await write({
      'main.ledger': '!include loop.ledger\ninclude year.ledger\n',
      'loop.ledger': '!include main.ledger\n',
      'year.ledger': fixed('2026-01-03', '100'),
    });
    // ledger refuses such a journal itself; the search must get that far.
    expect(await preview('2026-01-03', '100', FIX)).toBe('failed');
  });

  const TWO_DECIMALS = 'commodity BTC\n    format BTC 1.00\n\n';
  const COINS = `2026/01/01 Open
    Assets:Wallet          BTC 0.91
    Equity:Opening
`;
  // Posts to the wallet whenever a posting names it, the typed balance too.
  const RULE = `
= /^Assets:Wallet$/
    Assets:Wallet          BTC 0.20
    Equity:Rule            BTC -0.20
`;
  it.each([
    ['a gap too small to book', TWO_DECIMALS + COINS, '0.906', '-0.004'],
    ['a gap too small above it', TWO_DECIMALS + COINS, '0.914', '0.004'],
    ['a match', TWO_DECIMALS + COINS, '0.91', undefined],
    ['a gap ledger books', TWO_DECIMALS + COINS, '0.9', undefined],
    ['a typed amount that raises the decimals', COINS, '0.906', undefined],
    [
      'a small target on an account holding none',
      TWO_DECIMALS + OPENING,
      '0.004',
      '0.004',
    ],
  ])(
    'reports only a gap ledger would not book: %s',
    async (_, journal, targetAmount, gap) => {
      await write({ 'main.ledger': journal });
      expect(
        await getFixBalancePreview({
          account: 'Assets:Wallet',
          targetAmount,
          targetCurrency: 'BTC',
          date: '2026-01-03',
        })
      ).toMatchObject({
        unbookable: gap
          ? { account: 'Assets:Wallet', quantity: gap, commodity: 'BTC' }
          : null,
      });
    }
  );

  it('keeps what an automated transaction adds to the typed balance out of the figures', async () => {
    await write({ 'main.ledger': TWO_DECIMALS + RULE + COINS });
    expect(
      await getFixBalancePreview({
        account: 'Assets:Wallet',
        targetAmount: '1.106',
        targetCurrency: 'BTC',
        date: '2026-01-03',
      })
    ).toMatchObject({
      before: ['BTC 1.11'],
      adjustment: 'BTC -0.004',
      unbookable: { quantity: '-0.004' },
    });
  });

  it.each(['BTC2', '"BTC2"'])(
    'reads a commodity whose name ledger needs quoted, typed as %s',
    async (targetCurrency) => {
      await write({
        'main.ledger': (TWO_DECIMALS + COINS).replaceAll('BTC', '"BTC2"'),
      });
      expect(
        await getFixBalancePreview({
          account: 'Assets:Wallet',
          targetAmount: '0.906',
          targetCurrency,
          date: '2026-01-03',
        })
      ).toMatchObject({
        before: ['"BTC2" 0.91'],
        unbookable: { quantity: '-0.004' },
      });
    }
  );

  it('still reads the balance for an account a save would refuse', async () => {
    await write({ 'main.ledger': OPENING });
    expect(
      await getFixBalancePreview({
        account: 'Assets:Wallet  x',
        targetAmount: '100',
        targetCurrency: 'USDT',
        date: '2026-01-03',
      })
    ).toMatchObject({ before: ['0'], unbookable: null });
  });

  it('never follows an include put in the account', async () => {
    await write({ 'main.ledger': OPENING });
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'fix-outside-'));
    onTestFinished(() => fs.rm(outside, { recursive: true, force: true }));
    const secret = path.join(outside, 'secret.ledger');
    // ledger cannot parse it, so following the include fails the preview.
    await fs.writeFile(secret, '2026/01/01 Broken\n    A  1 USDT\n');
    expect(
      await getFixBalancePreview({
        account: `Assets:Wallet)  USDT 1\ninclude ${secret}\n2026-01-03 More\n    (Assets:Wallet`,
        targetAmount: '100',
        targetCurrency: 'USDT',
        date: '2026-01-03',
      })
    ).toMatchObject({ before: ['0'], unbookable: null });
  });

  it('reads only the balance without a number to aim at', async () => {
    await write({ 'main.ledger': OPENING });
    expect(figures(await preview('2026-01-03', 'abc'))).toEqual({
      before: ['97.00 USDT'],
      adjustment: null,
    });
  });

  it('has nothing to show without a date', async () => {
    expect(await preview('', '100')).toBeNull();
  });

  it('fails when the edited entry is gone or ledger cannot read', async () => {
    await write({ 'main.ledger': OPENING });
    expect(await preview('2026-01-03', '100', FIX)).toBe('failed');
    await write({ 'main.ledger': '2026/01/01 Broken\n    A  1 USDT\n' });
    expect(await preview('2026-01-03', '100')).toBe('failed');
  });

  it('lets an expired session redirect to sign-in', async () => {
    requireUser.mockImplementation(() => redirect('/sign-in'));
    await expect(preview('2026-01-03', '100')).rejects.toMatchObject({
      digest: expect.stringContaining('NEXT_REDIRECT'),
    });
  });
});
