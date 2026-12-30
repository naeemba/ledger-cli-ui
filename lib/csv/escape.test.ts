import { describe, it, expect } from 'vitest';
import { escapeField, formatRow } from './escape';

describe('escapeField', () => {
  it('passes through plain ascii', () => {
    expect(escapeField('USD')).toBe('USD');
  });
  it('returns empty string for null and undefined', () => {
    expect(escapeField(null)).toBe('');
    expect(escapeField(undefined)).toBe('');
  });
  it('quotes a field containing a comma', () => {
    expect(escapeField('Smith, John')).toBe('"Smith, John"');
  });
  it('quotes and doubles a field containing a double-quote', () => {
    expect(escapeField('say "hi"')).toBe('"say ""hi"""');
  });
  it('quotes a field containing LF', () => {
    expect(escapeField('line1\nline2')).toBe('"line1\nline2"');
  });
  it('quotes a field containing CR', () => {
    expect(escapeField('line1\rline2')).toBe('"line1\rline2"');
  });
  it('turns a would-be formula into text', () => {
    expect(escapeField('=HYPERLINK("http://x","click")')).toBe(
      `"'=HYPERLINK(""http://x"",""click"")"`
    );
    expect(escapeField('+SUM(A1)')).toBe("'+SUM(A1)");
    expect(escapeField('-2+3')).toBe("'-2+3");
    expect(escapeField('@cmd')).toBe("'@cmd");
    expect(escapeField('\t=1')).toBe("'\t=1");
  });
  it('leaves a plain number alone, negative or not', () => {
    expect(escapeField('-5')).toBe('-5');
    expect(escapeField('-0.00000001')).toBe('-0.00000001');
    expect(escapeField('+12')).toBe('+12');
    expect(escapeField('-1,234.50')).toBe('"-1,234.50"');
    expect(escapeField('-1.234,50')).toBe('"-1.234,50"');
  });
});

describe('formatRow', () => {
  it('joins escaped fields with commas', () => {
    expect(formatRow(['a', 'b', 'c'])).toBe('a,b,c');
  });
  it('escapes individual fields', () => {
    expect(formatRow(['a,b', 'c"d', null])).toBe('"a,b","c""d",');
  });
});
