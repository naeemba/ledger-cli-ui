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

  it('names every unbalanced transaction by its header line, slashes intact', async () => {
    const main = path.join(tmp, 'main.ledger');
    const sub = path.join(tmp, 'sub.ledger');
    await fs.writeFile(main, 'include ./sub.ledger\n');
    // Saved transactions carry a uid comment, which ledger quotes too.
    const unbalanced = (date: string, payee: string, uid: string) => [
      `${date} ${payee}`,
      `    ; :uid: 1f3c9a2e-0000-4000-8000-00000000000${uid}`,
      '    Assets:Crypto:Bingx     1 USDT',
      '    Assets:Crypto:Wallet1  -2 USDT',
      '',
    ];
    await fs.writeFile(
      sub,
      [
        ...unbalanced('2026/04/01', 'Bingx transfer', '1'),
        ...unbalanced('2026/04/02', 'Second gap', '2'),
        ...unbalanced('2026/04/03', 'Third gap', '3'),
      ].join('\n')
    );
    const result = await verifyJournalParseable(main);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toBe(
        'Error: Transaction does not balance (While balancing transaction from "<journal>", lines 1-4: ' +
          '2026/04/01 Bingx transfer); ' +
          'Error: Transaction does not balance (While balancing transaction from "<journal>", lines 6-9: ' +
          '2026/04/02 Second gap); ' +
          'Error: Transaction does not balance (While balancing transaction from "<journal>", lines 11-14: ' +
          '2026/04/03 Third gap)'
      );
    }
  });

  it('refuses an include outside the journal directory before ledger reads it', async () => {
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'verify-outside-'));
    try {
      const secret = path.join(outside, 'secret.txt');
      await fs.writeFile(
        secret,
        '2026/01/01 SECRET_PAYEE hunter2\n    A  1 USD\n    B  -2 USD\n'
      );
      const main = path.join(tmp, 'main.ledger');
      await fs.writeFile(main, `include ${secret}\n`);
      const result = await verifyJournalParseable(main);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.message).toContain(
          'includes a file outside your journal folder'
        );
        expect(result.message).not.toMatch(/SECRET_PAYEE|hunter2/);
      }
    } finally {
      await fs.rm(outside, { recursive: true, force: true });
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
  // assertJournalConfined refuses such an include first; this is the line
  // behind it.
  it('does not quote a transaction from a file outside the journal directory', () => {
    const stderr = [
      'In file included from "/srv/data/u1/main.ledger", line 1:',
      'While balancing transaction from "/etc/secret.txt", lines 1-3:',
      '> 2026/01/01 SECRET_PAYEE hunter2',
      'Error: Transaction does not balance',
    ].join('\n');
    expect(sanitizeLedgerError(stderr, '/srv/data/u1')).toBe(
      'Error: Transaction does not balance (While balancing transaction from "<journal>", lines 1-3:)'
    );
  });

  it('quotes nothing outside a balancing block', () => {
    const stderr = [
      'While parsing file "/srv/data/u1/main.ledger", line 1:',
      '> include /srv/data/u1/other.ledger',
      'Error: Could not find specified file',
    ].join('\n');
    expect(sanitizeLedgerError(stderr, '/srv/data/u1')).toBe(
      'Error: Could not find specified file (While parsing file "<journal>", line 1:)'
    );
  });
});
