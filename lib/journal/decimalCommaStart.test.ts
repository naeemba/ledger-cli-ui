import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findDecimalCommaStart } from './decimalCommaStart';

let directory: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'decimal-comma-start-'));
});

afterEach(() => fs.rm(directory, { recursive: true, force: true }));

describe('findDecimalCommaStart', () => {
  it.each<{
    name: string;
    files: Record<string, string>;
    starts: Record<string, number>;
  }>([
    {
      name: 'starts after the option line, and reaches only files included below it',
      files: {
        'main.ledger':
          'include above.ledger\n--decimal-comma\ninclude below.ledger\n',
        'above.ledger': '; above\n',
        'below.ledger': '; below\n',
      },
      starts: { 'main.ledger': 2, 'above.ledger': Infinity, 'below.ledger': 0 },
    },
    {
      name: 'carries an option set in an included file on into main and the next include',
      files: {
        'main.ledger': '; main\ninclude first.ledger\ninclude second.ledger\n',
        'first.ledger': '--decimal-comma\n',
        'second.ledger': '; second\n',
      },
      starts: { 'main.ledger': 2, 'first.ledger': 1, 'second.ledger': 0 },
    },
    {
      name: 'covers main and its includes when the user price file sets the option',
      files: {
        'prices.ledger': '--decimal-comma\n',
        'main.ledger': 'include included.ledger\n',
        'included.ledger': '; included\n',
      },
      starts: {
        'prices.ledger': 1,
        'main.ledger': 0,
        'included.ledger': 0,
        'not-included.ledger': 0,
      },
    },
    {
      name: 'reads a file nothing includes as if included at the top of main',
      files: { 'main.ledger': '--decimal-comma\n' },
      starts: { 'not-included.ledger': Infinity },
    },
    {
      name: 'never starts in a journal without the option',
      files: {
        'main.ledger': 'include included.ledger\n',
        'included.ledger': '; included\n',
      },
      starts: { 'main.ledger': Infinity, 'included.ledger': Infinity },
    },
    {
      name: 'skips an option and an include inside a comment block, not an option after it',
      files: {
        'main.ledger':
          'comment\n--decimal-comma\ninclude option.ledger\nend comment\ninclude definitions.ledger\n--decimal-comma\n',
        'option.ledger': '--decimal-comma\n',
        'definitions.ledger': '; definitions\n',
      },
      starts: { 'main.ledger': 6, 'definitions.ledger': Infinity },
    },
    {
      name: 'never starts when the option is only inside a comment block',
      files: { 'main.ledger': 'comment\n--decimal-comma\nend comment\n' },
      starts: { 'main.ledger': Infinity },
    },
  ])('$name', async ({ files, starts }) => {
    for (const [file, text] of Object.entries(files)) {
      await fs.writeFile(path.join(directory, file), text);
    }
    const decimalCommaStart = await findDecimalCommaStart({
      mainPath: path.join(directory, 'main.ledger'),
      priceDbPath: null,
      userPriceDbPath:
        'prices.ledger' in files ? path.join(directory, 'prices.ledger') : null,
    });
    const found = Object.keys(starts).map((file) => [
      file,
      decimalCommaStart(path.join(directory, file)),
    ]);
    expect(Object.fromEntries(found)).toEqual(starts);
  });

  it("refuses an include outside the user's folder", async () => {
    const journal = path.join(directory, 'journal');
    const other = path.join(directory, 'other');
    await fs.mkdir(journal);
    await fs.mkdir(other);
    await fs.writeFile(path.join(other, 'main.ledger'), '--decimal-comma\n');
    const mainPath = path.join(journal, 'main.ledger');
    await fs.writeFile(
      mainPath,
      'include missing/../../other/main.ledger\ninclude /dev/null\n--decimal-comma\n'
    );
    const readFile = vi.spyOn(fs, 'readFile');
    try {
      const decimalCommaStart = await findDecimalCommaStart({
        mainPath,
        priceDbPath: null,
        userPriceDbPath: null,
      });
      expect(decimalCommaStart(mainPath)).toBe(3);
      const filesRead = new Set(readFile.mock.calls.map(([file]) => file));
      expect([...filesRead]).toEqual([await fs.realpath(mainPath)]);
    } finally {
      readFile.mockRestore();
    }
  });
});
