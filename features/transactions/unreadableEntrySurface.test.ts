import { describe, expect, it } from 'vitest';
import { pickEditSurface } from './editSurface';
import { initDraft } from './entry/draftReducer';
import { parseJournalFile } from '@/lib/journal/parser';
import { unreadableLines } from '@/lib/journal/unreadableLines';

// Opens `journal`'s entry the way the edit dialog does: the loader's draft,
// and its journal text when a line of it does not parse.
const open = (journal: string) => {
  const [transaction] = parseJournalFile('main.ledger', journal);
  const draft = initDraft(
    transaction.withDefaultCurrency('KIRT').toWire('edit'),
    'KIRT'
  );
  const unreadable = unreadableLines(transaction.rawBlock);
  const unreadableText =
    unreadable.length > 0 ? transaction.rawBlock : undefined;
  return { transaction, draft, unreadable, unreadableText };
};

// Each holds a posting the parser cannot read, beside two it can that make a
// plain expense: without the guard, the Expense form opens on the two and a
// save deletes the third.
const UNREADABLE = {
  'an inline posting comment': [
    '2026-12-01 Lunch',
    '    Expenses:Food  10 KIRT',
    '    Assets:Cash  -10 KIRT',
    '    Expenses:Tip  0 KIRT  ; note',
  ].join('\n'),
  'an amount with an assertion': [
    '2026-12-01 Lunch',
    '    Expenses:Food  649 Kirt',
    '    Assets:Cash  -649 Kirt',
    '    Assets:Bank  0 Kirt = 15,124.1064 Kirt',
  ].join('\n'),
};

describe('opening an entry with a line the parser cannot read', () => {
  for (const [name, journal] of Object.entries(UNREADABLE)) {
    it(`opens ${name} in Raw, showing the line`, () => {
      const { draft, unreadable, unreadableText } = open(journal);
      expect(unreadable).toEqual([journal.split('\n')[3]]);
      // The draft has already lost the line, and alone it reads as an expense.
      expect(draft.postings).toHaveLength(2);
      expect(pickEditSurface(draft).kind).toBe('type');

      expect(pickEditSurface(draft, unreadableText)).toEqual({ kind: 'raw' });
      expect(unreadableText).toBe(journal);
    });
  }

  it('reads the card examples as unreadable too', () => {
    for (const line of [
      '    Assets:Cash  -10 KIRT  ; note',
      '    Assets:Bank  -649 Kirt = 15,124.1064 Kirt',
    ]) {
      const { unreadable } = open(`2026-12-01 Entry\n${line}\n    Equity:X`);
      expect(unreadable).toEqual([line]);
    }
  });
});

describe('balance assignments with no amount, beside a blank posting', () => {
  // The owner's entry: ledger infers the fee from both assignments, so losing
  // either one changes it.
  const MOVE_BTC = [
    '2026/12/06 move BTC to Tangem Third',
    '    Assets:Crypto:Tangem:First  = 0 BTC',
    '    Assets:Crypto:Tangem:Third  = 1.02943231 BTC',
    '    Expenses:Fees',
  ].join('\n');

  it('reads every posting, keeps both assignments, and opens in Raw', () => {
    const { draft, unreadableText } = open(MOVE_BTC);
    expect(unreadableText).toBeUndefined();
    expect(draft.postings.map((posting) => posting.assertion)).toEqual([
      { amount: '0', currency: 'BTC' },
      { amount: '1.02943231', currency: 'BTC' },
      undefined,
    ]);
    expect(pickEditSurface(draft, unreadableText)).toEqual({ kind: 'raw' });
  });
});
