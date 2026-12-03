import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  maskJournalDirectory,
  sanitizeLedgerError,
  verifyJournalParseable,
} from './verify';

let tmp: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'verify-'));
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('verifyJournalParseable', () => {
  it('returns ok for a syntactically valid journal', async () => {
    const file = path.join(tmp, 'main.ledger');
    await fs.writeFile(
      file,
      '2024-09-01 lunch\n    Expenses:Food  USD 10\n    Assets:Cash\n'
    );
    const result = await verifyJournalParseable(file);
    expect(result.ok).toBe(true);
  });

  it('returns ok for an empty stub journal', async () => {
    const file = path.join(tmp, 'main.ledger');
    await fs.writeFile(file, '; just a comment\n');
    const result = await verifyJournalParseable(file);
    expect(result.ok).toBe(true);
  });

  it('returns ok for a multi-file journal via include', async () => {
    const main = path.join(tmp, 'main.ledger');
    const sub = path.join(tmp, 'sub.ledger');
    await fs.writeFile(main, 'include ./sub.ledger\n');
    await fs.writeFile(
      sub,
      '2024-09-01 lunch\n    Expenses:Food  USD 10\n    Assets:Cash\n'
    );
    const result = await verifyJournalParseable(main);
    expect(result.ok).toBe(true);
  });

  it('returns parse failure for a journal where postings do not balance', async () => {
    const file = path.join(tmp, 'main.ledger');
    await fs.writeFile(
      file,
      '2024-09-01 oops\n    Expenses:Food  USD 10\n    Assets:Cash  USD -7\n'
    );
    const result = await verifyJournalParseable(file);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      // Surface ledger's actual diagnostic, not just the (often useless) first
      // "In file included from"/"While parsing" context line.
      expect(result.message).toMatch(/Error: Transaction does not balance/);
    }
  });

  it('redacts absolute paths in error messages', async () => {
    // Unbalanced transactions are reliably rejected by ledger and produce
    // a stderr line that references the file path. We use that to assert
    // the sanitize() redaction holds.
    const file = path.join(tmp, 'main.ledger');
    await fs.writeFile(
      file,
      '2024-09-01 oops\n    Expenses:Food  USD 10\n    Assets:Cash  USD -7\n'
    );
    const result = await verifyJournalParseable(file);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).not.toContain(tmp);
      expect(result.message).not.toMatch(/\/[A-Za-z]+\/[A-Za-z]/);
    }
  });

  it('surfaces the real error, not the "In file included from" context, for an included file', async () => {
    // Reproduces the reported bug: an unbalanced transaction lives in an
    // included file, so ledger's FIRST stderr line is the unhelpful
    // "In file included from ... line N:". The message must carry the actual
    // diagnostic instead.
    const main = path.join(tmp, 'main.ledger');
    const sub = path.join(tmp, 'sub.ledger');
    await fs.writeFile(main, 'include ./sub.ledger\n');
    await fs.writeFile(
      sub,
      '2024-09-01 oops\n    Expenses:Food  USD 10\n    Assets:Cash  USD -7\n'
    );
    const result = await verifyJournalParseable(main);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/Error: Transaction does not balance/);
      expect(result.message).not.toMatch(/^In file included from/);
      expect(result.message).not.toContain(tmp);
    }
  });

  it('names each unbalanced transaction by its date and payee, slashes intact', async () => {
    const main = path.join(tmp, 'main.ledger');
    const sub = path.join(tmp, 'sub.ledger');
    await fs.writeFile(main, 'include ./sub.ledger\n');
    await fs.writeFile(
      sub,
      [
        '2026/04/01 Bingx transfer',
        '    Assets:Bingx    100 USDT',
        '    Assets:Wallet   -99 USDT',
        '',
        '2026/04/02 Second gap',
        '    Assets:Bingx    1 USDT',
        '    Assets:Wallet   -2 USDT',
        '',
      ].join('\n')
    );
    const result = await verifyJournalParseable(main);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toBe(
        'Error: Transaction does not balance (While balancing transaction from "<journal>", lines 1-3: ' +
          '2026/04/01 Bingx transfer | Assets:Bingx 100 USDT | Assets:Wallet -99 USDT); ' +
          'Error: Transaction does not balance (While balancing transaction from "<journal>", lines 5-7: ' +
          '2026/04/02 Second gap | Assets:Bingx 1 USDT | Assets:Wallet -2 USDT)'
      );
    }
  });

  it('returns parse failure when the file is missing', async () => {
    const result = await verifyJournalParseable(
      path.join(tmp, 'missing.ledger')
    );
    expect(result.ok).toBe(false);
  });
});

describe('maskJournalDirectory', () => {
  const dir = path.resolve('data/journals/u1');

  it('hides the journal directory', () => {
    expect(maskJournalDirectory(`    ${dir}/main.ledger\n`, dir)).toBe(
      '    <journal>/main.ledger\n'
    );
  });

  it('leaves dates and accounts alone', () => {
    const register = '2024/01/01 Opening  Assets:Cash    $100';
    expect(maskJournalDirectory(register, dir)).toBe(register);
  });

  it('keeps the source lines of an error block readable', () => {
    const block = [
      `While parsing file "${dir}/main.ledger", line 3:`,
      '> 2024/01/01 Opening',
      'Error: Transaction does not balance',
    ].join('\n');
    expect(maskJournalDirectory(block, dir)).toBe(
      [
        'While parsing file "<journal>/main.ledger", line 3:',
        '> 2024/01/01 Opening',
        'Error: Transaction does not balance',
      ].join('\n')
    );
  });
});

describe('sanitizeLedgerError', () => {
  it('masks an absolute path quoted in a source line but keeps its date', () => {
    const stderr = [
      'While parsing file "/srv/data/u1/main.ledger", line 1:',
      '> include /srv/data/u1/other.ledger',
      '> 2026/04/01 Bingx transfer',
      'Error: Could not find specified file',
    ].join('\n');
    expect(sanitizeLedgerError(stderr)).toBe(
      'Error: Could not find specified file (While parsing file "<journal>", line 1: include <journal> | 2026/04/01 Bingx transfer)'
    );
  });
});
