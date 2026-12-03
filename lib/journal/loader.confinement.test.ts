import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveIncludes, RefusedJournalDirectiveError } from './loader';
import { verifyJournalParseable } from './verify';

// verifyJournalParseable runs the guard and then the real ledger binary, so an
// accepted journal here is one ledger itself parsed, and a refused one is one
// ledger never saw.

const transaction = (payee: string) =>
  `2024/01/01 ${payee}\n    Expenses:Food    1 USD\n    Assets:Cash\n`;

let tmp: string;
let journal: string;
let main: string;

const write = async (relative: string, text: string) => {
  const file = path.join(tmp, relative);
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
  tmp = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'confinement-'))
  );
  journal = path.join(tmp, 'journal');
  main = path.join(journal, 'main.ledger');
  await write('other/main.ledger', transaction('Another user'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(tmp, { recursive: true, force: true });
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
      path.join(tmp, 'other/main.ledger'),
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

  it.each(['!include', '@include'])(
    'refuses `%s`, which ledger reads as include',
    async (directive) => {
      await write('journal/main.ledger', `${directive} ../other/main.ledger\n`);
      await expectRefused(`${directive} ../other/main.ledger`);
    }
  );

  it('judges `~` by the home folder it expands to', async () => {
    vi.stubEnv('HOME', path.join(tmp, 'other'));
    await write('journal/main.ledger', 'include ~/main.ledger\n');
    await expectRefused('include ~/main.ledger');
  });

  it("refuses `~name`, another account's home", async () => {
    await write('journal/main.ledger', 'include ~root/x.ledger\n');
    await expectRefused('include ~root/x.ledger');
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

  it.each(['python', '!python', '@python', 'python print(1)'])(
    'refuses a `%s` block before it can run',
    async (directive) => {
      const marker = path.join(tmp, 'ran');
      await write(
        'journal/main.ledger',
        `${directive}\n    open(${JSON.stringify(marker)}, "w").write("x")\n${transaction('Mine')}`
      );
      await expectRefused(directive);
      await expect(fs.access(marker)).rejects.toThrow();
    }
  );

  it.each(['import os', '!import os', '@import os'])(
    'refuses `%s`',
    async (directive) => {
      await write('journal/main.ledger', `${directive}\n`);
      await expectRefused(directive);
    }
  );

  it('leaves a missing include for ledger to report', async () => {
    await write('journal/main.ledger', 'include nope/missing.ledger\n');
    const result = await verifyJournalParseable(main);
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining('File to include was not found'),
    });
  });
});
