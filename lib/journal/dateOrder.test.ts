import { describe, expect, it } from 'vitest';
import { insertInDateOrder, replaceInDateOrder } from './dateOrder';

const NEW = '2026-12-13 New\n    A  1 X\n    B';
const journal = (...lines: string[]) => [...lines, ''].join('\n');

describe('insertInDateOrder', () => {
  it('leaves periodic and automated entries and directives in place', () => {
    const text = journal(
      '2026/12/10 Ten',
      '    A  1 X',
      '    B',
      '',
      '~ Monthly',
      '    A  1 X',
      '    B',
      '',
      '= expr true',
      '    C  1',
      '',
      'P 2026/12/12 X 2 Y',
      '',
      '2026/12/16 Sixteen',
      '    A  1 X',
      '    B'
    );
    expect(insertInDateOrder(text, '2026-12-13', NEW)).toBe(
      text.replace('2026/12/16', `${NEW}\n\n2026/12/16`)
    );
  });

  it('keeps comments directly above the later entry with it', () => {
    const text = journal(
      '2026/12/10 Ten',
      '    A  1 X',
      '    B',
      '',
      '; December, second half',
      '',
      '; paid by card',
      '2026/12/16 Sixteen',
      '    A  1 X',
      '    B'
    );
    expect(insertInDateOrder(text, '2026-12-13', NEW)).toBe(
      text.replace('; paid by card', `${NEW}\n\n; paid by card`)
    );
  });

  it.each(['comment', '!comment'])(
    'skips dates inside %s and apply blocks',
    (opening) => {
      const text = journal(
        opening,
        '2026/12/20 Commented out',
        'end comment',
        '',
        'apply account Personal',
        '2026/12/18 Inside apply',
        '    A  1 X',
        '    B',
        'end apply account',
        '',
        '2026/12/16 Sixteen',
        '    A  1 X',
        '    B'
      );
      expect(insertInDateOrder(text, '2026-12-13', NEW)).toBe(
        text.replace('2026/12/16', `${NEW}\n\n2026/12/16`)
      );
    }
  );

  it('reads the primary date of an aux-dated header and pads short parts', () => {
    const text = journal('2026/12/14=2026/12/01 Aux', '    A  1 X', '    B');
    expect(insertInDateOrder(text, '2026-12-13', NEW)).toBe(
      `${NEW}\n\n${text}`
    );
    const short = journal('2026.12.9 Short', '    A  1 X', '    B');
    expect(insertInDateOrder(short, '2026-12-13', NEW)).toBe(
      `${short}\n${NEW}\n`
    );
  });

  it('adds a blank line before when the later entry had none above it', () => {
    const text = journal('include other.ledger', '2026/12/16 Sixteen', '    A');
    expect(insertInDateOrder(text, '2026-12-13', NEW)).toBe(
      journal(
        'include other.ledger',
        '',
        NEW,
        '',
        '2026/12/16 Sixteen',
        '    A'
      )
    );
  });

  it('goes after the last earlier entry, past a stray later date above it', () => {
    const text = journal(
      '2026/12/01 Opening',
      '    A  1 X',
      '    B',
      '',
      '2062/12/05 Typo year',
      '    A  1 X',
      '    B',
      '',
      '2026/12/10 Check',
      '    A  1 X',
      '    B'
    );
    expect(insertInDateOrder(text, '2026-12-13', NEW)).toBe(
      `${text}\n${NEW}\n`
    );
    expect(insertInDateOrder(text, '2026-12-05', NEW)).toBe(
      text.replace('2062/12/05', `${NEW}\n\n2062/12/05`)
    );
  });
});

describe('replaceInDateOrder', () => {
  const text = journal(
    '2026/12/16 Sixteen',
    '    A  1 X',
    '    B',
    '',
    '2026/12/10 Ten',
    '    A  1 X',
    '    B'
  );
  const ten = { startLine: 5, endLine: 7, date: '2026-12-10' };

  it('keeps an entry whose date is unchanged in place, out of order or not', () => {
    const block = '2026-12-10 Ten again\n    A  1 X\n    B';
    expect(replaceInDateOrder(text, ten, '2026-12-10', block)).toBe(
      text.replace('2026/12/10 Ten', '2026-12-10 Ten again')
    );
  });

  it('moves an entry whose new date puts it elsewhere', () => {
    const block = '2026-12-20 Twenty\n    A  1 X\n    B';
    const sixteen = { startLine: 1, endLine: 3, date: '2026-12-16' };
    expect(replaceInDateOrder(text, sixteen, '2026-12-20', block)).toBe(
      journal('2026/12/10 Ten', '    A  1 X', '    B', '', block)
    );
  });

  it('changes only its own lines when the new date keeps its place', () => {
    const sorted = journal(
      '2026/12/10 Ten',
      '    A  1 X',
      '    B',
      '2026/12/16 Sixteen',
      '    A  1 X',
      '    B'
    );
    const tenFirst = { startLine: 1, endLine: 3, date: '2026-12-10' };
    const block = '2026-12-11 Eleven\n    A  1 X\n    B';
    expect(replaceInDateOrder(sorted, tenFirst, '2026-12-11', block)).toBe(
      sorted.replace('2026/12/10 Ten', '2026-12-11 Eleven')
    );
  });

  it('keeps the blank line above a moved entry when another is directly under it', () => {
    const above = journal('2026/12/10 Ten', '    A  1 X', '    B', '');
    const under = journal('2026/12/18 Eighteen', '    A  1 X', '    B');
    const moved = journal('2026/12/16 Sixteen', '    A  1 X', '    B');
    const block = '2026-12-20 Twenty\n    A  1 X\n    B';
    const sixteen = { startLine: 5, endLine: 7, date: '2026-12-16' };
    expect(
      replaceInDateOrder(above + moved + under, sixteen, '2026-12-20', block)
    ).toBe(`${above}${under}\n${block}\n`);
  });

  it('removes only the blank line above an entry that ends the file', () => {
    const unterminated = text.slice(0, -1);
    const block = '2026-12-01 First\n    A  1 X\n    B';
    expect(replaceInDateOrder(unterminated, ten, '2026-12-01', block)).toBe(
      `${block}\n\n2026/12/16 Sixteen\n    A  1 X\n    B`
    );
  });
});
