import { describe, expect, it } from 'vitest';
import { asDuplicate } from './duplicateDraft';
import { pickEditSurface, unreadableView } from './editSurface';
import { initDraft } from './entry/draftReducer';
import { parseJournalFile } from '@/lib/journal/parser';
import {
  lockedEntryMessage,
  unreadableCopyMessage,
  unreadableEntryOf,
  unreadableLineMessage,
} from '@/lib/journal/unreadableEntry';

// Opens `journal`'s entry the way the edit dialog does: the loader's draft,
// and its journal text when a line of it does not parse.
const open = (journal: string, usesDecimalComma = false) => {
  const [transaction] = parseJournalFile('main.ledger', journal);
  const draft = initDraft(
    transaction.withDefaultCurrency('KIRT').toWire('edit'),
    'KIRT'
  );
  return {
    draft,
    lines: transaction.unparsedLines,
    unreadable: unreadableEntryOf(transaction, usesDecimalComma),
  };
};

// Each holds a posting the parser cannot read, beside two it can that make a
// plain expense: without the guard, the Expense form opens on the two and a
// save deletes the third.
const UNREADABLE = {
  'a per-unit price': [
    '2026-12-01 Lunch',
    '    Expenses:Food  10 KIRT',
    '    Assets:Cash  -10 KIRT',
    '    Expenses:Tip  0 KIRT @ 1 USD',
  ].join('\n'),
  'a lot price': [
    '2026-12-01 Lunch',
    '    Expenses:Food  649 Kirt',
    '    Assets:Cash  -649 Kirt',
    '    Assets:Bank  0 Kirt {1 USD}',
  ].join('\n'),
};

describe('opening an entry with a line the parser cannot read', () => {
  for (const [name, journal] of Object.entries(UNREADABLE)) {
    it(`opens ${name} in Raw, showing the line`, () => {
      const { draft, lines, unreadable } = open(journal);
      expect(lines).toEqual([journal.split('\n')[3]]);
      // The draft has already lost the line, and alone it reads as an expense.
      expect(draft.postings).toHaveLength(2);
      expect(pickEditSurface(draft).kind).toBe('type');

      expect(pickEditSurface(draft, unreadable)).toEqual({ kind: 'raw' });
      expect(unreadable).toEqual({
        text: journal,
        lines: [journal.split('\n')[3]],
      });
    });
  }

  it('tells the editor and the copier which line is left out', () => {
    const { unreadable } = open(UNREADABLE['a per-unit price']);
    if (!unreadable) throw new Error('expected an unreadable line');
    expect(unreadableLineMessage(unreadable.lines[0])).toContain(
      '"Expenses:Tip  0 KIRT @ 1 USD". Saving it here would delete that line'
    );
    const copy = asDuplicate({
      ok: true,
      draft: {
        date: '2026-12-01',
        payee: 'Lunch',
        status: 'none',
        postings: [],
      },
      fingerprint: '',
      accounts: [],
      payees: [],
      defaultCurrency: 'KIRT',
      currencies: [],
      unreadable,
    });
    expect(unreadableCopyMessage(copy.unreadable?.lines[0] ?? '')).toContain(
      'This copy leaves out a line the editor cannot read: "Expenses:Tip  0 KIRT @ 1 USD"'
    );
  });

  it('shows an edit read-only and lets a copy be edited, each with its notice', () => {
    const { unreadable } = open(UNREADABLE['a per-unit price']);
    expect(unreadableView('edit', unreadable)).toEqual({ locked: unreadable });
    expect(unreadableView('duplicate', unreadable)).toEqual({
      notice: unreadableCopyMessage('    Expenses:Tip  0 KIRT @ 1 USD'),
    });
    expect(unreadableView('edit', undefined)).toEqual({});
  });

  it('reads a per-unit price or a lot price as unreadable on the first posting', () => {
    for (const line of [
      '    Assets:Cash  -10 KIRT @ 1 USD',
      '    Assets:Bank  -649 Kirt {1 USD}',
    ]) {
      const { lines } = open(`2026-12-01 Entry\n${line}\n    Equity:X`);
      expect(lines).toEqual([line]);
    }
  });
});

describe('opening an entry with a decimal comma', () => {
  const lunch = (amount: string) =>
    `2026-12-01 Lunch\n    Expenses:Food  ${amount} USD\n    Assets:Cash`;

  it('locks an edit and a copy, whose draft holds another number', () => {
    const { draft, unreadable } = open(lunch('87,75'));
    expect(draft.postings[0].amount).toBe('8775');
    expect(pickEditSurface(draft, unreadable)).toEqual({ kind: 'raw' });
    for (const mode of ['edit', 'duplicate'] as const)
      expect(unreadableView(mode, unreadable)).toEqual({ locked: unreadable });
    expect(lockedEntryMessage(unreadable!)).toContain(
      '"Expenses:Food  87,75 USD". Such entries are read-only here'
    );
  });

  it('locks 1,234 only where the journal sets --decimal-comma', () => {
    expect(open(lunch('1,234'), true).unreadable?.hasMisreadAmount).toBe(true);
    expect(open(lunch('1,234')).unreadable).toBeUndefined();
  });

  it('locks 1.234 only where the journal sets --decimal-comma', () => {
    const { unreadable } = open(lunch('1.234'), true);
    expect(unreadable?.lines).toEqual(['    Expenses:Food  1.234 USD']);
    for (const mode of ['edit', 'duplicate'] as const)
      expect(unreadableView(mode, unreadable)).toEqual({ locked: unreadable });
    expect(lockedEntryMessage(unreadable!)).toMatch(/point.*thousands/);
    expect(open(lunch('1.234')).unreadable).toBeUndefined();
  });
});

describe('balance assignments with no amount, beside a blank posting', () => {
  // A transfer whose fee ledger infers the fee from both assignments, so losing
  // either one changes it.
  const MOVE_BTC = [
    '2026/12/06 move BTC to Tangem Third',
    '    Assets:Crypto:Tangem:First  = 0 BTC',
    '    Assets:Crypto:Tangem:Third  = 1.02943231 BTC',
    '    Expenses:Fees',
  ].join('\n');

  it('reads every posting, keeps both assignments, and opens in Raw', () => {
    const { draft, unreadable } = open(MOVE_BTC);
    expect(unreadable).toBeUndefined();
    expect(draft.postings.map((posting) => posting.assertion)).toEqual([
      { amount: '0', currency: 'BTC' },
      { amount: '1.02943231', currency: 'BTC' },
      undefined,
    ]);
    expect(pickEditSurface(draft, unreadable)).toEqual({ kind: 'raw' });
  });
});
