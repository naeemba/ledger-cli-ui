import { describe, it, expect } from 'vitest';
import {
  parseHeader,
  parseJournalFile,
  parsePostingLine,
  parseBlock,
} from './parser';
import { expectLinearTime, longRunOfSpaces } from '@/lib/test-utils/linearTime';

describe('parseHeader', () => {
  it('parses YYYY-MM-DD with no status', () => {
    expect(parseHeader('2024-09-01 lunch')).toEqual({
      date: '2024-09-01',
      status: 'none',
      payee: 'lunch',
    });
  });

  it('parses YYYY/MM/DD and normalizes to YYYY-MM-DD', () => {
    expect(parseHeader('2024/09/01 lunch')).toEqual({
      date: '2024-09-01',
      status: 'none',
      payee: 'lunch',
    });
  });

  it('parses cleared marker', () => {
    expect(parseHeader("2024-09-01 * Trader Joe's")).toEqual({
      date: '2024-09-01',
      status: 'cleared',
      payee: "Trader Joe's",
    });
  });

  it('parses pending marker', () => {
    expect(parseHeader('2024-09-01 ! rent')).toEqual({
      date: '2024-09-01',
      status: 'pending',
      payee: 'rent',
    });
  });

  it('trims payee whitespace', () => {
    expect(parseHeader('2024-09-01    lunch with darya   ')).toEqual({
      date: '2024-09-01',
      status: 'none',
      payee: 'lunch with darya',
    });
  });

  it('returns null for non-header lines', () => {
    expect(parseHeader('    Expenses:Food  10')).toBeNull();
    expect(parseHeader('; a comment')).toBeNull();
    expect(parseHeader('')).toBeNull();
  });

  it('returns null for missing payee', () => {
    expect(parseHeader('2024-09-01')).toBeNull();
    expect(parseHeader('2024-09-01 *')).toBeNull();
  });
});

describe('parsePostingLine', () => {
  it('parses currency-before amount with space indent', () => {
    expect(parsePostingLine('    Expenses:Food  USD 10')).toEqual({
      account: 'Expenses:Food',
      amount: '10',
      currency: 'USD',
    });
  });

  it('parses currency-after amount with tab indent', () => {
    expect(parsePostingLine('\tExpenses:Family\t322 Kirt')).toEqual({
      account: 'Expenses:Family',
      amount: '322',
      currency: 'Kirt',
    });
  });

  it('strips comma thousands separators', () => {
    expect(parsePostingLine('\tAssets:Bank\t-1,000 Kirt')).toEqual({
      account: 'Assets:Bank',
      amount: '-1000',
      currency: 'Kirt',
    });
  });

  it('parses negative amount', () => {
    expect(parsePostingLine('    Assets:Cash  USD -42.50')).toEqual({
      account: 'Assets:Cash',
      amount: '-42.50',
      currency: 'USD',
    });
  });

  it('returns blank amount for bare-account auto-balance', () => {
    expect(parsePostingLine('    Assets:Bank:Blubank')).toEqual({
      account: 'Assets:Bank:Blubank',
      amount: '',
      currency: '',
    });
  });

  it('reads a bare amount as commodity-less, the way ledger does', () => {
    expect(parsePostingLine('    Expenses:Food    -1,000.5')).toEqual({
      account: 'Expenses:Food',
      amount: '-1000.5',
      currency: '',
    });
  });

  it('handles decimal amounts', () => {
    expect(parsePostingLine('\tAssets:Bank\t65.14 Kirt')).toEqual({
      account: 'Assets:Bank',
      amount: '65.14',
      currency: 'Kirt',
    });
  });

  it('returns null for non-posting lines', () => {
    expect(parsePostingLine('2024-09-01 lunch')).toBeNull();
    expect(parsePostingLine('    ; note')).toBeNull();
    expect(parsePostingLine('')).toBeNull();
  });
});

describe('parseJournalFile', () => {
  it('ends a transaction at the next line that is not indented', () => {
    const lunch = [
      '2024-09-01 lunch',
      '    Expenses:Food  USD 10',
      '    Assets:Cash',
    ];
    const coffee = [
      '2024-09-02 coffee',
      '    Expenses:Coffee  USD 4',
      '    Assets:Cash',
    ];
    const text = [...lunch, ...coffee, '; September, week two', ''].join('\n');

    const transactions = parseJournalFile('main.ledger', text);

    expect(
      transactions.map(({ startLine, endLine, rawBlock }) => ({
        startLine,
        endLine,
        rawBlock,
      }))
    ).toEqual([
      { startLine: 1, endLine: 3, rawBlock: lunch.join('\n') },
      { startLine: 4, endLine: 6, rawBlock: coffee.join('\n') },
    ]);
  });
});

describe('parseBlock', () => {
  it('parses a basic transaction', () => {
    const block = [
      '2024-09-01 lunch',
      '    Expenses:Food  USD 10',
      '    Assets:Cash',
    ].join('\n');
    const result = parseBlock(block);
    expect(result).not.toBeNull();
    expect(result!.date).toBe('2024-09-01');
    expect(result!.payee).toBe('lunch');
    expect(result!.uid).toBeNull();
    expect(result!.note).toBeNull();
    expect(result!.postings).toEqual([
      { account: 'Expenses:Food', amount: '10', currency: 'USD' },
      { account: 'Assets:Cash', amount: '', currency: '' },
    ]);
  });

  it('extracts UID from a metadata comment line', () => {
    const block = [
      '2024-09-01 lunch',
      '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
      '    Expenses:Food  USD 10',
      '    Assets:Cash',
    ].join('\n');
    const result = parseBlock(block);
    expect(result!.uid).toBe('01HZX5G5KJDS9HQRYK8E5T0DJC');
    expect(result!.note).toBeNull();
  });

  it('collects non-UID comments into note', () => {
    const block = [
      '2024-09-01 lunch',
      '    ; with darya',
      '    ; split the bill',
      '    Expenses:Food  USD 10',
      '    Assets:Cash',
    ].join('\n');
    const result = parseBlock(block);
    expect(result!.note).toBe('with darya\nsplit the bill');
  });

  it('separates UID from note when both present', () => {
    const block = [
      '2024-09-01 lunch',
      '    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC',
      '    ; with darya',
      '    Expenses:Food  USD 10',
      '    Assets:Cash',
    ].join('\n');
    const result = parseBlock(block);
    expect(result!.uid).toBe('01HZX5G5KJDS9HQRYK8E5T0DJC');
    expect(result!.note).toBe('with darya');
  });

  it('returns null when first line is not a header', () => {
    expect(parseBlock('    Expenses:Food  USD 10')).toBeNull();
    expect(parseBlock('')).toBeNull();
  });

  it('reports non-empty lines it cannot parse as postings', () => {
    const block = [
      '2024-09-01 lunch',
      '    Expenses:Food  USD 10',
      'Assets:Cash', // un-indented: not a header, comment, or posting
    ].join('\n');
    const result = parseBlock(block);
    expect(result!.postings).toEqual([
      { account: 'Expenses:Food', amount: '10', currency: 'USD' },
    ]);
    expect(result!.unparsedLines).toEqual(['Assets:Cash']);
  });

  it('leaves unparsedLines empty for a clean block', () => {
    const block = [
      '2024-09-01 lunch',
      '    Expenses:Food  USD 10',
      '    Assets:Cash',
    ].join('\n');
    expect(parseBlock(block)!.unparsedLines).toEqual([]);
  });
});

describe('parsePostingLine — cost and assertion', () => {
  it('parses a total-cost (@@) posting', () => {
    expect(parsePostingLine('    Assets:EUR-Wallet   EUR 92 @@ $ 100')).toEqual(
      {
        account: 'Assets:EUR-Wallet',
        amount: '92',
        currency: 'EUR',
        cost: { amount: '100', currency: '$' },
      }
    );
  });
  it('parses a bare balance-assertion posting (no amount)', () => {
    expect(parsePostingLine('    Assets:Checking   = $ 1234.56')).toEqual({
      account: 'Assets:Checking',
      amount: '',
      currency: '',
      assertion: { amount: '1234.56', currency: '$' },
    });
  });
  it('still parses a plain amount posting with no cost/assertion', () => {
    expect(parsePostingLine('    Expenses:Groceries   USD 42.50')).toEqual({
      account: 'Expenses:Groceries',
      amount: '42.50',
      currency: 'USD',
    });
  });
  it('still parses a bare posting (no amount at all)', () => {
    expect(parsePostingLine('    Equity:Adjustments')).toEqual({
      account: 'Equity:Adjustments',
      amount: '',
      currency: '',
    });
  });
  it('returns null when the cost side is malformed', () => {
    expect(
      parsePostingLine('    Assets:EUR-Wallet   EUR 92 @@ garbage')
    ).toBeNull();
  });
});

describe('parsePostingLine on a long run of spaces', () => {
  it.each([
    ['a carriage return after it', `  a${longRunOfSpaces}x\ry`],
    ['a semicolon before it', `  a;b${longRunOfSpaces}x`],
  ])('runs in linear time with %s', (_, line) =>
    expectLinearTime(() => parsePostingLine(line))
  );
});

describe('parsePostingLine with trailing whitespace', () => {
  it.each([
    ['trailing spaces', '  Assets:Cash  10 USD   '],
    ['a CRLF line ending', '  Assets:Cash  10 USD\r'],
  ])('reads a posting with %s', (_, line) => {
    expect(parsePostingLine(line)).toEqual({
      account: 'Assets:Cash',
      amount: '10',
      currency: 'USD',
    });
  });

  it('reads a bare posting with a CRLF line ending', () => {
    expect(parsePostingLine('  Assets:Cash\r')).toEqual({
      account: 'Assets:Cash',
      amount: '',
      currency: '',
    });
  });
});

describe('parsePostingLine — comments and assertions on an amount', () => {
  it('keeps an inline comment on its posting', () => {
    expect(parsePostingLine('    Assets:Cash  -10 KIRT  ; note')).toEqual({
      account: 'Assets:Cash',
      amount: '-10',
      currency: 'KIRT',
      comment: 'note',
    });
    expect(parsePostingLine('    Expenses:Fees  ; :fee:')).toEqual({
      account: 'Expenses:Fees',
      amount: '',
      currency: '',
      comment: ':fee:',
    });
  });

  it('reads a `;` before the account separator as part of the account, as ledger does', () => {
    expect(parsePostingLine('    Expenses:Fees ; :fee:')).toEqual({
      account: 'Expenses:Fees ; :fee:',
      amount: '',
      currency: '',
    });
    expect(parsePostingLine('    Expenses:Fees ; :fee:  10 KIRT')).toEqual({
      account: 'Expenses:Fees ; :fee:',
      amount: '10',
      currency: 'KIRT',
    });
  });

  it('reads an amount with a balance assertion', () => {
    expect(
      parsePostingLine('    Assets:Bank  -649 Kirt = 15,124.1064 Kirt')
    ).toEqual({
      account: 'Assets:Bank',
      amount: '-649',
      currency: 'Kirt',
      assertion: { amount: '15124.1064', currency: 'Kirt' },
    });
    expect(
      parsePostingLine('    Assets:BTC  0.1 BTC @@ 5000 USD = 1 BTC  ; buy')
    ).toEqual({
      account: 'Assets:BTC',
      amount: '0.1',
      currency: 'BTC',
      cost: { amount: '5000', currency: 'USD' },
      assertion: { amount: '1', currency: 'BTC' },
      comment: 'buy',
    });
  });

  it('still refuses what it cannot read', () => {
    expect(parsePostingLine('    Assets:Bank  -649 Kirt = 1 = 2')).toBeNull();
    expect(parsePostingLine('    Assets:Bank  0 BTC @ 5 USD')).toBeNull();
  });
});

describe('parseBlock — comment lines below a posting', () => {
  it('keeps them on the posting above, and the ones before any on the entry', () => {
    const block = parseBlock(
      [
        '2026-12-01 Lunch',
        '    ; header note',
        '    Expenses:Food  10 KIRT',
        '    ; :reconciled:',
        '    Assets:Cash  -10 KIRT  ; paid',
        '    ; second line',
      ].join('\n')
    );
    expect(block?.note).toBe('header note');
    expect(block?.unparsedLines).toEqual([]);
    expect(block?.postings.map((posting) => posting.comment)).toEqual([
      ':reconciled:',
      'paid\nsecond line',
    ]);
  });
});
