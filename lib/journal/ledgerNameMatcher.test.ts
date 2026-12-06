import { describe, expect, it } from 'vitest';
import { ledgerNameMatcher } from './ledgerNameMatcher';

describe('ledgerNameMatcher', () => {
  // ledger 3.4.1 drops the `\` and keeps `+` as regex, so `include a\+.ledger`
  // reads `aa.ledger` and not `a+.ledger` (checked against the binary).
  it.each([
    ['A?.LEDGER', 'ab.ledger', true],
    ['a\\+.ledger', 'aa.ledger', true],
    ['a\\+.ledger', 'a+.ledger', false],
    ['[0-9]*.ledger', '2026-01.ledger', true],
    ['[0-9]*.ledger', 'old-main.ledger', false],
    ['[[:digit:]]*.ledger', '2026-01.ledger', true],
    ['[[:digit:]]*.ledger', 'old-main.ledger', false],
    ['a+b*', 'aab-x', true],
    ['a\\?b.ledger', 'b.ledger', true],
    ['[0-9]+.ledger', '2026.ledger', true],
    ['[0-9]+.ledger', '.ledger', false],
    ['a+', '', false],
  ])('%s matches %s: %s', (pattern, name, matches) => {
    expect(ledgerNameMatcher(pattern)?.(name)).toBe(matches);
  });

  // Each of these is read differently by ledger and by JS, so the matcher
  // gives up rather than guess (all checked against the binary for the
  // classes and the `\b`, which ledger reads as a word boundary).
  it.each([
    ['a group', '(a\\+)\\+.ledger'],
    ['an alternation', 'a|b.ledger'],
    ['a quantifier on a quantifier', 'a\\+\\?'],
    ['an unterminated class', '[abc'],
    ['a zero-width escape', 'price\\\\b-db.ledger'],
    ['a class opening with `]`', '[]p]rice-db.ledger'],
    ['a class opening with `^]`', '[^]x]rice-db.ledger'],
    ['a `*` after a POSIX class', 'price-db[[:digit:]*]ledger'],
    ['a name longer than NAME_MAX', `${'a'.repeat(256)}.ledger`],
  ])('leaves %s unread', (_label, pattern) => {
    expect(ledgerNameMatcher(pattern)).toBeNull();
  });

  // Each input below took seconds to minutes on the old code: `a+a+…b` in a
  // JS regex backtracks exponentially, and the tokenizer was quadratic on
  // unclosed `[` and exponential on `[` + backslashes.
  it.each([
    ['a\\+a\\+a\\+a\\+a\\+a\\+b', 'a'.repeat(250)],
    [`[${'\\\\'.repeat(120)}`, 'a'],
    ['['.repeat(255), 'a'],
    ['a\\*'.repeat(85), 'a'.repeat(254) + 'b'],
  ])('stays fast on %#', (pattern, name) => {
    const started = Date.now();
    ledgerNameMatcher(pattern)?.(name);
    expect(Date.now() - started).toBeLessThan(100);
  });
});
