import { describe, it, expect } from 'vitest';
import { initDraft } from './draftReducer';
import { applyRawText, isRawTextEdited, PARSE_ERROR } from './rawLensLogic';
import { formatLedgerText } from '@/lib/ledger/format';

const draft = initDraft({ date: '2026-06-30' }, 'USD');

describe('applyRawText', () => {
  it('returns a replaceAll action for a valid block', () => {
    const value = [
      '2026-06-30 * Groceries',
      '    Expenses:Food  USD 42.00',
      '    Assets:Checking  USD -42.00',
    ].join('\n');
    const { error, action } = applyRawText(value, draft, false);
    expect(error).toBeNull();
    expect(action).not.toBeNull();
    expect(action!.type).toBe('replaceAll');
  });

  it('flags an unparseable block with PARSE_ERROR and no action', () => {
    const { error, action } = applyRawText('not a transaction', draft, false);
    expect(error).toBe(PARSE_ERROR);
    expect(action).toBeNull();
  });

  it('flags a silently-dropped posting line', () => {
    const value =
      '2026-06-30 * Groceries\n    Expenses:Food  USD 1.00\n    Assets:Checking  USD -1.00\ngarbage';
    const { error, action } = applyRawText(value, draft, false);
    expect(error).toContain('Could not parse this line');
    expect(action).toBeNull();
  });
});

describe('a decimal comma typed in Raw', () => {
  const typed = [
    '2026-06-30 Groceries',
    '    Expenses:Food  87,75 USD',
    '    Assets:Checking',
  ].join('\n');

  it('is refused by name, and kept as typed by the re-align on blur', () => {
    const { error, action } = applyRawText(typed, draft, false);
    expect(error).toContain('decimal comma: "Expenses:Food  87,75 USD"');
    expect(action).toBeNull();
    expect(formatLedgerText(typed, false)).toContain('87,75 USD');
  });

  it('is 1,234 too where the journal sets --decimal-comma', () => {
    const grouped = typed.replace('87,75', '1,234');
    expect(applyRawText(grouped, draft, true).error).toContain('1,234 USD');
    expect(formatLedgerText(grouped, true)).toContain('1,234 USD');
  });

  it('still takes a comma that groups thousands', () => {
    const { error, action } = applyRawText(
      typed.replace('87,75', '87,701.406'),
      draft,
      false
    );
    expect(error).toBeNull();
    expect(action).toMatchObject({
      state: { postings: [{ amount: '87701.406' }, {}] },
    });
  });
});

describe('isRawTextEdited', () => {
  const opened = [
    '2026-09-15 * Groceries',
    '    Expenses:Food  USD 42.00',
    '    Assets:Checking',
  ].join('\n');

  it('counts an edit that does not parse yet', () => {
    const halfTyped = opened.replace('2026-09-15', '2026-09-1');
    expect(applyRawText(halfTyped, draft, false).action).toBeNull();
    expect(isRawTextEdited(opened, halfTyped, false)).toBe(true);
  });

  it('counts a posting line with no account yet', () => {
    expect(isRawTextEdited(opened, `${opened}\n    5`, false)).toBe(true);
  });

  it('does not count untouched text', () => {
    expect(isRawTextEdited(opened, opened, false)).toBe(false);
  });

  it('does not count the re-align the editor applies on blur', () => {
    const misaligned = opened.replace('Food  USD', 'Food      USD');
    expect(isRawTextEdited(misaligned, opened, false)).toBe(false);
  });
});
