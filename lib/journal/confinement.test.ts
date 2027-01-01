import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RefusedJournalDirectiveError,
  assertJournalConfined,
} from './confinement';
import { resolveIncludes } from './loader';
import { verifyJournalParseable } from './verify';
import { expectLinearTime, longRunOfSpaces } from '@/lib/test-utils/linearTime';

// verifyJournalParseable runs the guard and then the real ledger binary, so an
// accepted journal here is one ledger itself parsed, and a refused one is one
// ledger never saw.

const transaction = (payee: string) =>
  `2024/01/01 ${payee}\n    Expenses:Food    1 USD\n    Assets:Cash\n`;

let temporaryDirectory: string;
let journal: string;
let main: string;

const write = async (relative: string, text: string) => {
  const file = path.join(temporaryDirectory, relative);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
  return file;
};

const expectRefused = async (line: string) => {
  const result = await verifyJournalParseable(main);
  expect(result).toEqual({
    ok: false,
    message: expect.stringContaining(`main.ledger, line 1: "${line}"`),
  });
  await expect(resolveIncludes(main)).rejects.toBeInstanceOf(
    RefusedJournalDirectiveError
  );
  return result.ok ? '' : result.message;
};

beforeEach(async () => {
  temporaryDirectory = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'confinement-'))
  );
  journal = path.join(temporaryDirectory, 'journal');
  main = path.join(journal, 'main.ledger');
  await write('other/main.ledger', transaction('Another user'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(temporaryDirectory, { recursive: true, force: true });
});

describe('assertJournalConfined, before ledger runs', () => {
  it('accepts an include inside the journal folder', async () => {
    await write('journal/2024/q1.ledger', transaction('Mine'));
    await write('journal/main.ledger', 'include 2024/q1.ledger\n');
    expect(await verifyJournalParseable(main)).toEqual({ ok: true });
    expect(await resolveIncludes(main)).toEqual([
      main,
      path.join(journal, '2024/q1.ledger'),
    ]);
  });

  it("refuses an include of another user's journal", async () => {
    await write('journal/main.ledger', 'include ../other/main.ledger\n');
    await expectRefused('include ../other/main.ledger');
  });

  it('refuses a server file without echoing its content', async () => {
    await write('journal/main.ledger', 'include /etc/passwd\n');
    const message = await expectRefused('include /etc/passwd');
    expect(message).not.toMatch(/root:/);
  });

  it('refuses a symlink that points outside', async () => {
    await fs.mkdir(journal, { recursive: true });
    await fs.symlink(
      path.join(temporaryDirectory, 'other/main.ledger'),
      path.join(journal, 'link.ledger')
    );
    await write('journal/main.ledger', 'include link.ledger\n');
    await expectRefused('include link.ledger');
  });

  it('refuses a `..` that climbs out from behind a symlinked folder', async () => {
    // ledger opens `<journal>/deep/er/up/f.ledger/../x.ledger` as the OS
    // resolves it, from where `up` points (the journal), not lexically.
    await write('x.ledger', transaction('Outside'));
    await write('journal/deep/er/x.ledger', transaction('Lexical twin'));
    await fs.symlink(journal, path.join(journal, 'deep/er/up'));
    await write('journal/f.ledger', 'include ../x.ledger\n');
    await write('journal/main.ledger', 'include deep/er/up/f.ledger\n');
    const result = await verifyJournalParseable(main);
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining(
        'f.ledger, line 1: "include ../x.ledger"'
      ),
    });
  });

  it.each([
    '!include',
    '@include',
    '!!include',
    '@@include',
    '!@include',
    '@!include',
  ])('refuses `%s`, which ledger reads as include', async (directive) => {
    await write('journal/main.ledger', `${directive} ../other/main.ledger\n`);
    await expectRefused(`${directive} ../other/main.ledger`);
  });

  it('judges `~` by the home folder it expands to', async () => {
    vi.stubEnv('HOME', path.join(temporaryDirectory, 'other'));
    await write('journal/main.ledger', 'include ~/main.ledger\n');
    await expectRefused('include ~/main.ledger');
  });

  it("refuses `~name`, another account's home", async () => {
    await write('journal/main.ledger', 'include ~root/x.ledger\n');
    await expectRefused('include ~root/x.ledger');
  });

  it('refuses an include that starts with a backslash', async () => {
    await write('journal/main.ledger', 'include \\a.ledger\n');
    await expect(assertJournalConfined(main)).rejects.toBeInstanceOf(
      RefusedJournalDirectiveError
    );
  });

  it('judges a glob by the files it can match', async () => {
    await write('journal/a.ledger', transaction('A'));
    await write('journal/main.ledger', 'include ../other/*.ledger\n');
    await expectRefused('include ../other/*.ledger');

    await write('journal/main.ledger', 'include a*.ledger\n');
    expect(await verifyJournalParseable(main)).toEqual({ ok: true });
  });

  it('refuses a nested include, naming the file it is in', async () => {
    await write('journal/sub/q1.ledger', 'include ../../other/main.ledger\n');
    await write('journal/main.ledger', 'include sub/q1.ledger\n');
    expect(await verifyJournalParseable(main)).toEqual({
      ok: false,
      message: expect.stringContaining(
        'sub/q1.ledger, line 1: "include ../../other/main.ledger"'
      ),
    });
  });

  it.each([
    'python',
    '!python',
    '@python',
    '!!python',
    '@!python',
    'python print(1)',
  ])('refuses a `%s` block before it can run', async (directive) => {
    const marker = path.join(temporaryDirectory, 'ran');
    await write(
      'journal/main.ledger',
      `${directive}\n    open(${JSON.stringify(marker)}, "w").write("x")\n${transaction('Mine')}`
    );
    await expectRefused(directive);
    await expect(fs.access(marker)).rejects.toThrow();
  });

  it.each([
    'import os',
    '!import os',
    '@import os',
    '!!import os',
    '@!import os',
    '--import evil.py',
    '--import_ evil.py',
    '--output /tmp/x',
    '-xoutput /tmp/x',
    '--output=/tmp/x',
  ])('refuses `%s`', async (directive) => {
    await write('journal/main.ledger', `${directive}\n`);
    await expectRefused(directive);
  });

  // ledger stops reading a line at a NUL byte.
  it.each(['include ../other/main.ledger\0/x', 'python\0\n    print(1)'])(
    'refuses %j, read up to its NUL byte',
    async (text) => {
      await write('journal/main.ledger', `${text}\n`);
      await expect(assertJournalConfined(main)).rejects.toBeInstanceOf(
        RefusedJournalDirectiveError
      );
    }
  );

  // Only a space or tab separates the directive word from its target, so any
  // other blank character is part of the folder's name.
  it.each(['\v', '\r', '\f', '\u00a0', '\ufeff'])(
    'judges an include through a folder named %j by where it lands',
    async (name) => {
      await fs.mkdir(path.join(journal, name), { recursive: true });
      await write(
        'journal/main.ledger',
        `include ${name}/../../other/main.ledger\n`
      );
      await expect(assertJournalConfined(main)).rejects.toBeInstanceOf(
        RefusedJournalDirectiveError
      );
    }
  );

  it('judges an include through a folder whose name is not UTF-8 by where it lands', async () => {
    await fs.mkdir(
      Buffer.concat([Buffer.from(`${journal}/`), Buffer.of(0xff)]),
      { recursive: true }
    );
    await fs.writeFile(
      main,
      Buffer.from('include \xff/../../other/main.ledger\n', 'latin1')
    );
    await expect(assertJournalConfined(main)).rejects.toBeInstanceOf(
      RefusedJournalDirectiveError
    );
  });

  it('accepts an include with two marks inside the journal folder', async () => {
    const included = await write('journal/a.ledger', transaction('Mine'));
    await write('journal/main.ledger', '!!include a.ledger\n');
    expect(await assertJournalConfined(main)).toContain(included);
  });

  it('accepts an option that only changes how the journal is read', async () => {
    await write(
      'journal/main.ledger',
      `--input-date-format %Y/%m/%d\n--strict\n${transaction('Mine')}`
    );
    expect(await verifyJournalParseable(main)).toEqual({ ok: true });
  });

  // ledger reads `^accounts.ledger$` from the folder, never `tool.py`.
  it('ignores a sibling a plain include name cannot match', async () => {
    await write('journal/accounts.ledger', transaction('Mine'));
    await write('journal/tool.py', 'import os\n');
    await write('journal/main.ledger', 'include accounts.ledger\n');
    expect(await verifyJournalParseable(main)).toEqual({ ok: true });
  });

  // A space or parenthesis in a sibling's name doesn't make ledger read it.
  it('ignores a sibling with a space in its name', async () => {
    await write('journal/accounts.ledger', transaction('Mine'));
    await write('journal/bank import.py', 'import csv\n');
    await write('journal/notes (2024).md', '- buy milk\n');
    await write('journal/main.ledger', 'include accounts.ledger\n');
    expect(await verifyJournalParseable(main)).toEqual({ ok: true });
  });

  // boost's `^`/`$` match at an embedded line break, so ledger reads
  // `x\naccounts.ledger` for `include accounts.ledger`.
  it.each(['\n', '\r', '\f'])(
    'judges a sibling whose name holds %j around a plain include name',
    async (breakCharacter) => {
      await write('journal/accounts.ledger', transaction('Mine'));
      await write(
        `journal/x${breakCharacter}accounts.ledger`,
        'include ../other/main.ledger\n'
      );
      await write('journal/main.ledger', 'include accounts.ledger\n');
      expect(await verifyJournalParseable(main)).toEqual({
        ok: false,
        message: expect.stringContaining('"include ../other/main.ledger"'),
      });
    }
  );

  // ledger ignores case when it matches, so `A.ledger` still reads `a.ledger`.
  it('judges a plain include name by every case it matches', async () => {
    await write('journal/a.ledger', 'include ../other/main.ledger\n');
    await write('journal/main.ledger', 'include A.ledger\n');
    expect(await verifyJournalParseable(main)).toEqual({
      ok: false,
      message: expect.stringContaining(
        'a.ledger, line 1: "include ../other/main.ledger"'
      ),
    });
  });

  // ledger lists the named file's folder and reads every name its pattern
  // matches, so naming a real file does not stop `a+` matching `aa`.
  it('judges a named file by every sibling its pattern can match', async () => {
    await write('journal/a+.ledger', '');
    await write('journal/aa.ledger', 'include ../other/main.ledger\n');
    await write('journal/main.ledger', 'include a+.ledger\n');
    expect(await verifyJournalParseable(main)).toEqual({
      ok: false,
      message: expect.stringContaining(
        'aa.ledger, line 1: "include ../other/main.ledger"'
      ),
    });
  });

  // For `sub/`, ledger's folder is `sub` itself, not the one holding it.
  it('judges a trailing-slash include by the files inside that folder', async () => {
    await write('journal/sub/a', 'include ../../other/main.ledger\n');
    await write('journal/main.ledger', 'include sub/\n');
    expect(await verifyJournalParseable(main)).toEqual({
      ok: false,
      message: expect.stringContaining(
        'sub/a, line 1: "include ../../other/main.ledger"'
      ),
    });
  });

  // A target the matcher can't read counts every sibling as included, so the
  // owner's price-db.ledger goes unread rather than read twice; read as "none
  // included", every ledger run for the user would abort on the alias.
  it('counts every sibling as included for a pattern it cannot read', async () => {
    await write('journal/a.ledger', transaction('Mine'));
    await write('journal/price-db.ledger', '');
    await write('journal/main.ledger', 'include (a|b).ledger\n');
    expect(await assertJournalConfined(main)).toContain(
      path.join(journal, 'price-db.ledger')
    );
  });

  // That fallback only decides what counts as included: every file the
  // pattern could reach is still judged, so it can't open an outside file.
  it('still refuses an outside file behind a pattern it cannot read', async () => {
    await write('journal/main.ledger', 'include ../other/(m|x)ain.ledger\n');
    await expect(assertJournalConfined(main)).rejects.toBeInstanceOf(
      RefusedJournalDirectiveError
    );
    await write(
      'journal/main.ledger',
      `include ../other/${'m'.repeat(300)}*.ledger\n`
    );
    await expect(assertJournalConfined(main)).rejects.toBeInstanceOf(
      RefusedJournalDirectiveError
    );
  });

  it('refuses an include inside the price db ledger is handed', async () => {
    await write('journal/main.ledger', transaction('Mine'));
    const priceDb = await write(
      'journal/generated-prices.ledger',
      'include /etc/passwd\n'
    );
    const result = await verifyJournalParseable(main, priceDb);
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining(
        'generated-prices.ledger, line 1: "include /etc/passwd"'
      ),
    });
    expect(result.ok ? '' : result.message).not.toMatch(/root:/);
  });

  it('leaves a missing include for ledger to report', async () => {
    await write('journal/main.ledger', 'include nope/missing.ledger\n');
    const result = await verifyJournalParseable(main);
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining('File to include was not found'),
    });
  });
});

describe('a line with a long run of spaces', () => {
  it('is refused by the guard in linear time', async () => {
    await write('journal/main.ledger', `python${longRunOfSpaces}x\ry\n`);
    await expectLinearTime(() =>
      expect(assertJournalConfined(main)).rejects.toBeInstanceOf(
        RefusedJournalDirectiveError
      )
    );
  });

  it('is read as an include in linear time', async () => {
    await write('journal/main.ledger', `include a${longRunOfSpaces}x\n`);
    await expectLinearTime(() =>
      expect(resolveIncludes(main)).rejects.toThrow()
    );
  });
});

describe('an include line with a CRLF line ending', () => {
  it('is still refused when it leaves the folder', async () => {
    await write('journal/main.ledger', 'include ../other/main.ledger\r\n');
    await expect(assertJournalConfined(main)).rejects.toBeInstanceOf(
      RefusedJournalDirectiveError
    );
  });

  it('is still followed', async () => {
    await write('journal/a.ledger', transaction('Mine'));
    await write('journal/main.ledger', 'include a.ledger\r\n');
    expect(await resolveIncludes(main)).toEqual([
      main,
      path.join(journal, 'a.ledger'),
    ]);
    expect(await assertJournalConfined(main)).toContain(
      path.join(journal, 'a.ledger')
    );
  });
});
