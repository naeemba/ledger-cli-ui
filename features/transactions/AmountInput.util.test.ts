import { describe, it, expect } from 'vitest';
import {
  cleanAmountInput,
  groupAmountInput,
  caretAfterFormat,
  decimalPlaces,
  isUnreadableAmount,
  keepsTypedText,
} from './AmountInput.util';

describe('cleanAmountInput', () => {
  it('strips comma separators back to a raw number string', () => {
    expect(cleanAmountInput('1,234,567.89')).toBe('1234567.89');
  });

  it('keeps a single leading minus and drops minus elsewhere', () => {
    expect(cleanAmountInput('-1,234')).toBe('-1234');
    expect(cleanAmountInput('1-2-3')).toBe('123');
  });

  it('collapses multiple dots to the first one', () => {
    expect(cleanAmountInput('1.2.3')).toBe('1.23');
  });

  it('drops any other non-numeric characters', () => {
    expect(cleanAmountInput('$1 234abc.5')).toBe('1234.5');
  });

  it('returns empty for empty input', () => {
    expect(cleanAmountInput('')).toBe('');
  });
});

describe('groupAmountInput', () => {
  it('groups the integer part with comma thousands separators', () => {
    expect(groupAmountInput('1997.5')).toBe('1,997.5');
    expect(groupAmountInput('20000.0')).toBe('20,000.0');
    expect(groupAmountInput('1234567')).toBe('1,234,567');
  });

  it('preserves a negative sign', () => {
    expect(groupAmountInput('-1234567.89')).toBe('-1,234,567.89');
  });

  it('preserves a trailing dot so decimals can still be typed', () => {
    expect(groupAmountInput('1234.')).toBe('1,234.');
  });

  it('preserves a leading dot', () => {
    expect(groupAmountInput('.5')).toBe('.5');
  });

  it('does not group amounts below one thousand', () => {
    expect(groupAmountInput('42')).toBe('42');
  });

  it('is robust to already-grouped input', () => {
    expect(groupAmountInput('1,234')).toBe('1,234');
  });

  it('returns empty for empty input', () => {
    expect(groupAmountInput('')).toBe('');
  });
});

describe('decimalPlaces', () => {
  it('counts digits after the decimal point', () => {
    expect(decimalPlaces('1779.540')).toBe(3);
    expect(decimalPlaces('220.46')).toBe(2);
  });

  it('returns 0 when there is no decimal point', () => {
    expect(decimalPlaces('1234')).toBe(0);
  });

  it('ignores comma separators', () => {
    expect(decimalPlaces('1,779.540')).toBe(3);
  });

  it('returns 0 for a trailing dot with no decimals', () => {
    expect(decimalPlaces('1234.')).toBe(0);
  });

  it('returns 0 for empty input', () => {
    expect(decimalPlaces('')).toBe(0);
  });
});

describe('caretAfterFormat', () => {
  it('places the caret after the same number of significant chars', () => {
    // caret after "12" of raw "1234" → after "2" in "1,234" (index 3)
    expect(caretAfterFormat('1,234', 2)).toBe(3);
  });

  it('returns the start when no significant chars precede the caret', () => {
    expect(caretAfterFormat('1,234', 0)).toBe(0);
  });

  it('returns the end when all significant chars precede the caret', () => {
    expect(caretAfterFormat('1,234', 4)).toBe(5);
  });

  it('counts the minus sign as significant', () => {
    // caret after "-1" of "-1234" → after "1" in "-1,234" (index 2)
    expect(caretAfterFormat('-1,234', 2)).toBe(2);
  });
});

describe('isUnreadableAmount', () => {
  it('keeps text cleaning would turn into a different number', () => {
    expect(isUnreadableAmount('4.290,50')).toBe(true);
    expect(isUnreadableAmount('۴٬۲۹۰٫۵۰')).toBe(true);
    expect(isUnreadableAmount('290,50')).toBe(true);
    expect(isUnreadableAmount('4,50')).toBe(true);
    expect(isUnreadableAmount('1.234.567')).toBe(true);
    expect(isUnreadableAmount('0,125')).toBe(true);
    expect(isUnreadableAmount('-0,125')).toBe(true);
    expect(isUnreadableAmount('1234,567')).toBe(true);
    expect(isUnreadableAmount('1.234,567')).toBe(true);
    expect(isUnreadableAmount('1.000,000')).toBe(true);
  });

  it('lets grouped, signed and currency-marked amounts be cleaned', () => {
    expect(isUnreadableAmount('4,290.50')).toBe(false);
    expect(isUnreadableAmount('-1,000')).toBe(false);
    expect(isUnreadableAmount('$1 234abc.5')).toBe(false);
    expect(isUnreadableAmount('EUR 12.5')).toBe(false);
    expect(isUnreadableAmount('10,000')).toBe(false);
    expect(isUnreadableAmount('1,000,000.5')).toBe(false);
  });
});

// Replays keystrokes through the field's decision: each key appends `key` to
// the stored value (grouped for display), and the result is the stored value.
const typeKeys = (keys: string): string =>
  [...keys].reduce((stored, key) => {
    const shown = isUnreadableAmount(stored)
      ? stored
      : groupAmountInput(stored);
    const typed = shown + key;
    return keepsTypedText(stored, typed, key, false)
      ? typed
      : cleanAmountInput(typed);
  }, '');

describe('keepsTypedText', () => {
  it('keeps a typed decimal comma as text instead of shifting the number', () => {
    expect(typeKeys('290,50')).toBe('290,50');
    expect(typeKeys('4,50')).toBe('4,50');
    expect(typeKeys('4.290,50')).toBe('4.290,50');
    expect(typeKeys('0,125')).toBe('0,125');
    expect(typeKeys('-0,125')).toBe('-0,125');
    expect(typeKeys('1.234,567')).toBe('1.234,567');
  });

  it('cleans grouping commas typed by habit once each group is complete', () => {
    expect(typeKeys('1,000')).toBe('1000');
    expect(typeKeys('1,234.5')).toBe('1234.5');
    expect(typeKeys('12,345,678')).toBe('12345678');
  });

  it('cleans a grouped value backspaced through a group', () => {
    // `1,000` shown, backspace deletes a zero: no text is inserted.
    expect(keepsTypedText('1000', '1,00', null, false)).toBe(false);
    expect(cleanAmountInput('1,00')).toBe('100');
  });

  it('judges pasted text on its separators', () => {
    expect(keepsTypedText('', '290,50', '290,50', true)).toBe(true);
    expect(keepsTypedText('', '4,290.50', '4,290.50', true)).toBe(false);
    expect(keepsTypedText('', '0,125', '0,125', true)).toBe(true);
    expect(keepsTypedText('', '1234,567', '1234,567', true)).toBe(true);
    expect(keepsTypedText('', '12.345,678', '12.345,678', true)).toBe(true);
  });
});
