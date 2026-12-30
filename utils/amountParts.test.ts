import { describe, it, expect } from 'vitest';
import {
  groupMagnitude,
  parseAmountParts,
  type DecimalMark,
} from './amountParts';

describe('parseAmountParts', () => {
  it('parses a positive amount with a unit', () => {
    expect(parseAmountParts('$ 3,170.00', '.')).toEqual({
      unit: '$',
      magnitude: '3,170.00',
      negative: false,
      signed: 3170,
    });
  });
  it('parses a negative amount (minus after the unit)', () => {
    expect(parseAmountParts('$ -200.00', '.')).toEqual({
      unit: '$',
      magnitude: '200.00',
      negative: true,
      signed: -200,
    });
  });
  it('parses a code-style unit', () => {
    expect(parseAmountParts('USD 1,000.00', '.')).toEqual({
      unit: 'USD',
      magnitude: '1,000.00',
      negative: false,
      signed: 1000,
    });
  });
  it('parses a suffix (amount-first) word commodity like Kirt', () => {
    expect(parseAmountParts('71,214.5302 Kirt', '.')).toEqual({
      unit: 'Kirt',
      magnitude: '71,214.5302',
      negative: false,
      signed: 71214.5302,
    });
  });
  it('parses a negative suffix commodity', () => {
    expect(parseAmountParts('-1,234.56 Kirt', '.')).toEqual({
      unit: 'Kirt',
      magnitude: '1,234.56',
      negative: true,
      signed: -1234.56,
    });
  });
  it('parses a glued prefix symbol without a space', () => {
    expect(parseAmountParts('$33000.00', '.')).toEqual({
      unit: '$',
      magnitude: '33000.00',
      negative: false,
      signed: 33000,
    });
  });
  it('parses a unit-less amount', () => {
    expect(parseAmountParts('42.50', '.')).toEqual({
      unit: '',
      magnitude: '42.50',
      negative: false,
      signed: 42.5,
    });
  });
  it('returns empty parts for blank input', () => {
    expect(parseAmountParts('', '.')).toEqual({
      unit: '',
      magnitude: '',
      negative: false,
      signed: 0,
    });
  });

  it.each<[string, DecimalMark, number, string]>([
    ['87,75 USD', ',', 87.75, '87,75'],
    ['-1.234,50 USD', ',', -1234.5, '1.234,50'],
    ['1234567,50 USD', ',', 1234567.5, '1.234.567,50'],
    // Three digits after the only mark: the journal's mark decides.
    ['1,250 BTC', ',', 1.25, '1,250'],
    ['1.250 KIRT', ',', 1250, '1.250'],
    ['1,250 KIRT', '.', 1250, '1,250'],
    ['1.250 BTC', '.', 1.25, '1.250'],
    ['0,125 BTC', '.', 0.125, '0,125'],
    // One commodity declared `1.000,00 EUR` in a journal that writes points.
    ['1.234,50 EUR', '.', 1234.5, '1.234,50'],
  ])('reads %s in a journal that writes "%s"', (raw, mark, signed, grouped) => {
    const parts = parseAmountParts(raw, mark);
    expect(parts.signed).toBe(signed);
    expect(groupMagnitude(parts.magnitude, mark)).toBe(grouped);
  });
});
