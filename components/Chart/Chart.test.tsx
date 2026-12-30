// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import Chart, { truncateRowLabel } from './Chart';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

describe('Chart', () => {
  it.each([
    [16000000, '16,000,000'],
    [0.0000000034, '3.4E-9'],
  ])('labels the value axis of %d up to %s', async (value, tick) => {
    // The test DOM lays nothing out, and recharts draws nothing at size 0.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 600, 280)
    );
    await renderInDom(
      <Chart
        type="area"
        xKey="month"
        data={[
          { month: 'January', worth: 0 },
          { month: 'February', worth: value },
        ]}
        series={[{ key: 'worth', label: 'Net worth' }]}
      />
    );
    // recharts also leaves the text in a span it measures with.
    expect(screen.getByText(tick, { selector: 'tspan' })).toBeTruthy();
  });
});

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
