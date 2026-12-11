import { describe, expect, it } from 'vitest';
import { truncateRowLabel } from './Chart';

describe('truncateRowLabel', () => {
  it('leaves a label of 24 characters or fewer whole', () => {
    expect(truncateRowLabel('Expenses:Food:Groceries1', true)).toBe(
      'Expenses:Food:Groceries1'
    );
  });

  it('keeps the start of a long payee name', () => {
    expect(truncateRowLabel('Supermarket Chain Downtown Branch')).toBe(
      'Supermarket Chain Downt…'
    );
  });

  it('keeps sibling accounts under a long parent apart', () => {
    const fuel = truncateRowLabel('Expenses:Transportation:Fuel', true);
    const parking = truncateRowLabel('Expenses:Transportation:Parking', true);
    expect(fuel).toBe('…ses:Transportation:Fuel');
    expect(parking).toBe('…:Transportation:Parking');
    expect(fuel).not.toBe(parking);
  });
});
