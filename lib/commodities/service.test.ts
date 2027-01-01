import { randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommodityDefinitionService } from './service';
import {
  __resetSessionKeysForTest,
  LockedError,
} from '@/lib/crypto/sessionKeys';
import { GENERATED_PRICE_DB_NAME, getJournalDir } from '@/lib/journal/layout';
import { JournalRepository } from '@/lib/journal/repository';
import { getObjectStore, push, resetObjectStore } from '@/lib/storage';
import {
  setupTestDb,
  teardownTestDb,
  type TestDbContext,
} from '@/lib/test-utils/db';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import {
  signInTestSession,
  signOutTestSession,
  unlockTestSession,
} from '@/lib/test-utils/session';
import { execHermeticLedger } from '@/utils/hermeticLedger';
import { runLedgerForUser } from '@/utils/runLedgerForUser';

vi.mock('@/lib/auth-server', async () =>
  (await import('@/lib/test-utils/session')).authServerMock()
);

const USER = 'test-user';

/** The Bingx transfer from the owner's journal: at 2 BTC decimals its
 * 0.00400012 BTC gap is invisible and ledger accepts it. */
const bingxTransfer = (bingx: string) =>
  [
    '2024/02/21 transfer btc to bingx',
    '    Assets:Crypto:Wallet1     -0.018187 BTC',
    '    Assets:Crypto:Wallet1     -0.025888 BTC',
    '    Expenses:Wage              0.00003744 BTC',
    '    Expenses:Wage              0.00003744 BTC',
    `    Assets:Crypto:Bingx        ${bingx} BTC`,
    '',
  ].join('\n');

describe('CommodityDefinitionService', () => {
  let ctx: TestDbContext;
  let service: CommodityDefinitionService;
  let dir: string;

  beforeEach(async () => {
    ctx = await setupTestDb('commodities-');
    await ctx.insertUser(USER, 'Test', 'test@example.com');
    service = new CommodityDefinitionService(new JournalRepository(ctx.db));
    resetObjectStore();
    dir = getJournalDir(USER);
    await fs.rm(dir, { recursive: true, force: true });
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'main.ledger'),
      '2026-07-14 cigarette\n    Expenses:Wage    KIRT 0.9\n    Assets:Bank\n',
      'utf-8'
    );
  });

  afterEach(async () => {
    __resetSessionKeysForTest();
    signOutTestSession();
    await teardownTestDb(ctx);
    resetObjectStore();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('create writes definitions.ledger, includes it, and lists it back', async () => {
    const result = await service.create(USER, {
      symbol: 'KIRT',
      note: 'Iranian Thousand Toman',
      aliases: ['Kirt'],
      decimalPlaces: 1,
      nomarket: false,
      isDefault: false,
    });
    expect(result).toEqual({ ok: true });
    const main = await fs.readFile(path.join(dir, 'main.ledger'), 'utf-8');
    expect(main).toContain('include ./definitions.ledger');
    const rows = await service.list(USER);
    const kirt = rows.find((row) => row.symbol === 'KIRT');
    expect(kirt).toMatchObject({ decimalPlaces: 1, editable: true });
  });

  it('update rewrites only that block; remove deletes it', async () => {
    await service.create(USER, {
      symbol: 'KIRT',
      note: '',
      aliases: [],
      decimalPlaces: null,
      nomarket: false,
      isDefault: false,
    });
    await service.create(USER, {
      symbol: 'ADA',
      note: '',
      aliases: [],
      decimalPlaces: 2,
      nomarket: true,
      isDefault: false,
    });
    const updated = await service.update(USER, 'KIRT', {
      symbol: 'KIRT',
      note: 'toman',
      aliases: ['Kirt'],
      decimalPlaces: 1,
      nomarket: false,
      isDefault: false,
    });
    expect(updated).toEqual({ ok: true });
    const removed = await service.remove(USER, 'ADA');
    expect(removed).toEqual({ ok: true });
    const rows = await service.list(USER);
    expect(rows.map((row) => row.symbol)).toEqual(['KIRT']);
    expect(rows[0].note).toBe('toman');
  });

  it('setting default clears the previous holder', async () => {
    for (const symbol of ['KIRT', 'ADA']) {
      await service.create(USER, {
        symbol,
        note: '',
        aliases: [],
        decimalPlaces: null,
        nomarket: false,
        isDefault: symbol === 'KIRT',
      });
    }
    await service.update(USER, 'ADA', {
      symbol: 'ADA',
      note: '',
      aliases: [],
      decimalPlaces: null,
      nomarket: false,
      isDefault: true,
    });
    const rows = await service.list(USER);
    expect(rows.find((r) => r.symbol === 'KIRT')?.isDefault).toBe(false);
    expect(rows.find((r) => r.symbol === 'ADA')?.isDefault).toBe(true);
  });

  it('rolls back when ledger rejects the result', async () => {
    await service.create(USER, {
      symbol: 'BTC',
      note: '',
      aliases: [],
      decimalPlaces: null,
      nomarket: false,
      isDefault: false,
    });
    // An alias equal to an existing commodity symbol aborts ledger's parse.
    const result = await service.update(USER, 'BTC', {
      raw: 'commodity BTC\n\talias BTC',
    });
    expect(result.ok).toBe(false);
    const definitions = await fs.readFile(
      path.join(dir, 'definitions.ledger'),
      'utf-8'
    );
    expect(definitions).not.toContain('alias BTC');
  });

  it('restores the price file it rebuilt when ledger rejects the result', async () => {
    const priceDbPath = path.join(dir, GENERATED_PRICE_DB_NAME);
    const before = 'P 2026/12/01 BTC 80000 USD\n';
    await fs.writeFile(priceDbPath, before, 'utf-8');
    const rebuilding = new CommodityDefinitionService(
      new JournalRepository(ctx.db),
      async () => {
        await fs.writeFile(priceDbPath, 'P 2026/12/02 BTC 90000 USD\n');
      }
    );
    await rebuilding.create(USER, {
      symbol: 'BTC',
      note: '',
      aliases: [],
      decimalPlaces: null,
      nomarket: false,
      isDefault: false,
    });
    await fs.writeFile(priceDbPath, before, 'utf-8');

    // An alias equal to an existing commodity symbol aborts ledger's parse.
    const result = await rebuilding.update(USER, 'BTC', {
      raw: 'commodity BTC\n\talias BTC',
    });

    expect(result.ok).toBe(false);
    expect(await fs.readFile(priceDbPath, 'utf-8')).toBe(before);
  });

  it('refuses the save and keeps the journal readable when the rebuild fails', async () => {
    await push(USER);
    const repository = new JournalRepository(ctx.db);
    const failing = new CommodityDefinitionService(repository, () =>
      Promise.reject(new Error('database unavailable'))
    );

    const result = await failing.create(USER, {
      symbol: 'Kirt',
      note: '',
      aliases: ['KIRT'],
      decimalPlaces: null,
      nomarket: false,
      isDefault: false,
    });

    expect(result.ok).toBe(false);
    await expect(
      fs.access(path.join(dir, 'definitions.ledger'))
    ).rejects.toThrow();
    await expect(
      runLedgerForUser(USER, ['balance'], repository)
    ).resolves.toContain('KIRT');
  });

  it('rejects duplicate create and unknown update/remove symbols', async () => {
    await service.create(USER, {
      symbol: 'KIRT',
      note: '',
      aliases: [],
      decimalPlaces: null,
      nomarket: false,
      isDefault: false,
    });
    expect(
      (
        await service.create(USER, {
          symbol: 'KIRT',
          note: '',
          aliases: [],
          decimalPlaces: null,
          nomarket: false,
          isDefault: false,
        })
      ).ok
    ).toBe(false);
    expect((await service.remove(USER, 'NOPE')).ok).toBe(false);
  });

  it('preserves non-commodity lines between and after blocks on update/remove', async () => {
    await push(USER);
    const definitionsPath = path.join(dir, 'definitions.ledger');
    await fs.writeFile(
      definitionsPath,
      [
        'commodity KIRT',
        '\tnote toman',
        '',
        'account Assets:Bank:Blubank',
        'alias OldAccount=Assets:New',
        '',
        'commodity ADA',
        '\tnomarket',
        '',
      ].join('\n'),
      'utf-8'
    );
    const mainPath = path.join(dir, 'main.ledger');
    const main = await fs.readFile(mainPath, 'utf-8');
    await fs.writeFile(
      mainPath,
      main + '\ninclude ./definitions.ledger\n',
      'utf-8'
    );
    await push(USER);

    const updated = await service.update(USER, 'KIRT', {
      symbol: 'KIRT',
      note: 'toman',
      aliases: [],
      decimalPlaces: 1,
      nomarket: false,
      isDefault: false,
    });
    expect(updated).toEqual({ ok: true });
    let text = await fs.readFile(definitionsPath, 'utf-8');
    expect(text).toContain('account Assets:Bank:Blubank');
    expect(text).toContain('alias OldAccount=Assets:New');
    expect(text).toContain('commodity ADA');
    expect(text).toContain('\tnomarket');

    const removed = await service.remove(USER, 'ADA');
    expect(removed).toEqual({ ok: true });
    text = await fs.readFile(definitionsPath, 'utf-8');
    expect(text).toContain('account Assets:Bank:Blubank');
    expect(text).toContain('alias OldAccount=Assets:New');
    expect(text).not.toContain('commodity ADA');
  });

  it('lists commodities in other files as read-only', async () => {
    // First, push the initial main.ledger to the object store so pull() won't delete it
    await push(USER);

    // Append a commodity block to main.ledger
    const mainPath = path.join(dir, 'main.ledger');
    const current = await fs.readFile(mainPath, 'utf-8');
    const updated = current + '\ncommodity EUR\n\tnote hand-authored\n';
    await fs.writeFile(mainPath, updated, 'utf-8');

    // Push the updated main.ledger
    await push(USER);

    // List should now include the EUR commodity as read-only
    const rows = await service.list(USER);
    const eur = rows.find((row) => row.symbol === 'EUR');
    expect(eur).toMatchObject({
      file: 'main.ledger',
      editable: false,
      note: 'hand-authored',
    });
  });

  it('saving decimalPlaces changes ledger register rendering (0.9 no longer shows as 1)', async () => {
    const mainPath = path.join(dir, 'main.ledger');
    const register = async () => {
      // Same invocation production uses, so a stray LEDGER_* in a developer's
      // shell can't fail a test that would pass on the server.
      const { stdout } = await execHermeticLedger({ mainPath }, [
        'reg',
        'Expenses:Wage',
        '--format',
        '%t\n',
      ]);
      return stdout.trim();
    };

    // Push the initial main.ledger to the object store so pull() won't delete it.
    await push(USER);

    await service.create(USER, {
      symbol: 'KIRT',
      note: '',
      aliases: [],
      decimalPlaces: 0,
      nomarket: false,
      isDefault: false,
    });
    expect(await register()).toBe('KIRT 1'); // 0-decimal format rounds display

    await service.update(USER, 'KIRT', {
      symbol: 'KIRT',
      note: '',
      aliases: [],
      decimalPlaces: 1,
      nomarket: false,
      isDefault: false,
    });
    expect(await register()).toBe('KIRT 0.9');
  });

  it('raising BTC to 8 decimals exposes a transfer that only balanced at 2', async () => {
    const mainPath = path.join(dir, 'main.ledger');
    await fs.writeFile(mainPath, bingxTransfer('0.04'), 'utf-8');
    await push(USER);
    const btc = {
      symbol: 'BTC',
      note: '',
      aliases: [],
      nomarket: true,
      isDefault: false,
    };
    // At 2 decimals the 0.004 BTC gap is invisible and ledger accepts it.
    expect(await service.create(USER, { ...btc, decimalPlaces: 2 })).toEqual({
      ok: true,
    });

    const raised = await service.update(USER, 'BTC', {
      ...btc,
      decimalPlaces: 8,
    });
    expect(raised.ok).toBe(false);
    expect(!raised.ok && raised.message).toMatch(/does not balance/);
    const definitionsPath = path.join(dir, 'definitions.ledger');
    expect(await fs.readFile(definitionsPath, 'utf-8')).toContain(
      'format BTC 1,000.00\n'
    );

    // Once the owner books the real amount, the raise goes through.
    await fs.writeFile(mainPath, bingxTransfer('0.04400012'), 'utf-8');
    await push(USER);
    expect(
      await service.update(USER, 'BTC', { ...btc, decimalPlaces: 8 })
    ).toEqual({ ok: true });
    expect(await fs.readFile(definitionsPath, 'utf-8')).toContain(
      'format BTC 1,000.00000000\n'
    );
  });

  it('raising keeps the symbol where the format line put it', async () => {
    const btc = {
      symbol: 'BTC',
      note: '',
      aliases: [],
      decimalPlaces: 2,
      nomarket: true,
      isDefault: false,
    };
    const definitionsPath = path.join(dir, 'definitions.ledger');
    const posting = [
      '2024/02/21 fee',
      '    Expenses:Fees    0.00003744 BTC',
      '    Assets:Crypto:Wallet1',
      '',
    ].join('\n');
    const display = (definitions: string) =>
      withLedgerJournal(`${definitions}\n${posting}`, (run) =>
        run(['register', 'Expenses:Fees', '--format', '%(display_amount)\n'])
      );
    const raiseFrom = async (format: string) => {
      await service.create(USER, btc);
      expect(
        await service.update(USER, 'BTC', {
          raw: `commodity BTC\n\tformat ${format}\n\tnomarket`,
        })
      ).toEqual({ ok: true });
      expect(
        await service.update(USER, 'BTC', { ...btc, decimalPlaces: 8 })
      ).toEqual({ ok: true });
      const definitions = await fs.readFile(definitionsPath, 'utf-8');
      await service.remove(USER, 'BTC');
      return definitions;
    };

    // The owner's line: the trailing ₿ survives the raise and ledger still
    // parses it. Ledger renders this line with its leading symbol.
    const owners = await raiseFrom('BTC 1,000.00 ₿');
    expect(owners).toContain('\tformat BTC 1,000.00000000 ₿\n');
    expect(await display(owners)).toBe('BTC 0.00003744\n');

    // A suffix format stays a suffix: ledger keeps printing BTC after the number.
    const suffix = await raiseFrom('1,000.00 BTC');
    expect(suffix).toContain('\tformat 1,000.00000000 BTC\n');
    expect(await display(suffix)).toBe('0.00003744 BTC\n');
  });

  describe('in a --decimal-comma journal', () => {
    const btc = {
      symbol: 'BTC',
      note: '',
      aliases: [],
      nomarket: false,
      isDefault: false,
    };
    const fee = [
      '2026/01/01 fee',
      '    Expenses:Fees    1234,5 BTC',
      '    Assets:Wallet',
      '',
    ].join('\n');
    const store = async (main: string) => {
      await fs.writeFile(path.join(dir, 'main.ledger'), main);
      await push(USER);
    };
    const definitions = () =>
      fs.readFile(path.join(dir, 'definitions.ledger'), 'utf-8');

    // ledger reads `1.000` as 1000 only once it has passed the option, and the
    // app puts its include line above it.
    it.each([
      ['above', `--decimal-comma\n\n${fee}`],
      ['below', `--decimal-comma\ninclude ./definitions.ledger\n\n${fee}`],
    ])(
      'shows the decimals asked for, its include line %s the option',
      async (_position, main) => {
        for (const [decimalPlaces, shown] of [
          [0, 'BTC 1.234'],
          [2, 'BTC 1.234,50'],
        ] as const) {
          await fs.rm(path.join(dir, 'definitions.ledger'), { force: true });
          await store(main);
          expect(await service.create(USER, { ...btc, decimalPlaces })).toEqual(
            { ok: true }
          );
          const { stdout } = await execHermeticLedger(
            { mainPath: path.join(dir, 'main.ledger') },
            ['register', 'Expenses:Fees', '--format', '%(display_amount)\n']
          );
          expect(stdout).toBe(`${shown}\n`);
        }
      }
    );

    it('writes the format sample with a decimal comma, and reads it back', async () => {
      await store(`--decimal-comma\ninclude ./definitions.ledger\n\n${fee}`);
      await service.create(USER, { ...btc, decimalPlaces: 2 });
      expect(await definitions()).toContain('\tformat BTC 1.000,00\n');
      expect(await service.list(USER)).toMatchObject([
        { symbol: 'BTC', decimalPlaces: 2, opaque: false },
      ]);

      expect(
        await service.raiseDecimals(USER, 'definitions.ledger', 'BTC', 8)
      ).toEqual({ ok: true });
      expect(await definitions()).toContain('\tformat BTC 1.000,00000000\n');
    });

    it('keeps the decimal comma when an update changes the decimals', async () => {
      await store(`--decimal-comma\ninclude ./definitions.ledger\n\n${fee}`);
      await service.create(USER, { ...btc, decimalPlaces: 2 });
      expect(
        await service.update(USER, 'BTC', { ...btc, decimalPlaces: 4 })
      ).toEqual({ ok: true });
      expect(await definitions()).toContain('\tformat BTC 1.000,0000\n');
    });
  });

  it.each(['price-db.ledger', 'main.ledger'])(
    'raises only the format line of BTC declared in %s, in that file',
    async (file) => {
      // The owner's price-db.ledger: commodity blocks on top, P lines after.
      const block = 'commodity BTC\n\tformat BTC 1,000.00 ₿\n\tnomarket\n';
      const write = async (bingx: string) => {
        const transfer = bingxTransfer(bingx);
        if (file === 'main.ledger') {
          await fs.writeFile(path.join(dir, file), `${block}\n${transfer}`);
        } else {
          await fs.writeFile(path.join(dir, 'main.ledger'), transfer);
          await fs.writeFile(
            path.join(dir, file),
            `${block}\nP 2024/02/20 BTC 50,000 USD\n`
          );
        }
        await push(USER);
      };
      const read = () => fs.readFile(path.join(dir, file), 'utf-8');
      const btcRow = async () =>
        (await service.list(USER)).find((row) => row.symbol === 'BTC');

      await write('0.04');
      expect(await btcRow()).toMatchObject({ file, decimalPlaces: 2 });

      // Ledger reads the raised line, so the Bingx gap now fails to balance
      // and the file is put back as it was.
      const before = await read();
      const rejected = await service.raiseDecimals(USER, file, 'BTC', 8);
      expect(!rejected.ok && rejected.message).toMatch(/does not balance/);
      // The owner is told which transaction to fix, not only its line numbers,
      // and the journal's directory stays hidden.
      expect(!rejected.ok && rejected.message).toContain(
        '2024/02/21 transfer btc to bingx)'
      );
      expect(!rejected.ok && rejected.message).not.toContain(dir);
      expect(await read()).toBe(before);

      await write('0.04400012');
      const corrected = await read();
      expect(await service.raiseDecimals(USER, file, 'BTC', 8)).toEqual({
        ok: true,
      });
      expect(await read()).toBe(
        corrected.replace(
          '\tformat BTC 1,000.00 ₿\n',
          '\tformat BTC 1,000.00000000 ₿\n'
        )
      );
      expect(await btcRow()).toMatchObject({ file, decimalPlaces: 8 });
      await expect(
        fs.access(path.join(dir, 'definitions.ledger'))
      ).rejects.toThrow();
    }
  );

  it('raises only files it lists', async () => {
    for (const file of ['../main.ledger', 'generated-prices.ledger']) {
      expect(await service.raiseDecimals(USER, file, 'BTC', 8)).toEqual({
        ok: false,
        message: `${file} is not editable`,
      });
    }
  });

  it('refuses to raise a block with two format lines, or a missing symbol', async () => {
    const file = path.join(dir, 'price-db.ledger');
    const text =
      'commodity BTC\n\tformat BTC 1,000.00 ₿\n\tformat BTC 1,000.00 ₿\n';
    await fs.writeFile(file, text);
    await push(USER);
    expect(
      await service.raiseDecimals(USER, 'price-db.ledger', 'BTC', 8)
    ).toEqual({
      ok: false,
      message: 'BTC needs exactly one format line to raise',
    });
    expect(
      await service.raiseDecimals(USER, 'price-db.ledger', 'ETH', 8)
    ).toEqual({
      ok: false,
      message: 'ETH is not defined in price-db.ledger',
    });
    expect(await fs.readFile(file, 'utf-8')).toBe(text);
  });

  it('list refuses a keyless session the decrypted local copy', async () => {
    // Browser A unlocks and syncs; its decrypted files stay on disk. Browser
    // B signs in to the same account with no key and must not be served them.
    unlockTestSession(USER, randomBytes(32), 'browser-a');
    await fs.writeFile(
      path.join(dir, 'definitions.ledger'),
      'commodity KIRT\n'
    );
    await push(USER, { refreshShares: false });

    signInTestSession(USER, 'browser-b');
    await expect(service.list(USER)).rejects.toBeInstanceOf(LockedError);
  });

  it('list still lists local blocks when storage is down', async () => {
    await fs.writeFile(
      path.join(dir, 'definitions.ledger'),
      'commodity KIRT\n'
    );
    getObjectStore().list = async () => {
      throw new Error('storage down');
    };

    const rows = await service.list(USER);
    expect(rows.map((row) => row.symbol)).toContain('KIRT');
  });
});
