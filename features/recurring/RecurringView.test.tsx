import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import RecurringView from './RecurringView';

vi.mock('./actions/createRecurring', () => ({
  createRecurringAction: async () => ({ ok: true }) as never,
}));
vi.mock('./actions/deleteRecurring', () => ({
  deleteRecurringAction: async () => ({ ok: true }) as never,
}));

// Each account picker's props, in render order: its "Use …" row only exists
// once the popup is open and typed into.
const { pickers } = vi.hoisted(() => ({
  pickers: [] as {
    id?: string;
    options: string[];
    freeTextValue?: (typed: string) => string;
  }[],
}));
vi.mock('@/components/Combobox', () => ({
  default: (props: (typeof pickers)[number]) => {
    pickers.push(props);
    return null;
  },
}));

describe('RecurringView', () => {
  it('creates a typed entry account under Expenses and a typed payer under Assets', () => {
    const accounts = ['Expenses:Food', 'Assets:Bank', 'Income:Salary'];
    renderToStaticMarkup(
      <RecurringView rows={[]} baseCurrency="USD" accounts={accounts} />
    );

    const [spentOn, paidFrom] = pickers;
    // A salary recurs too, so the entry line lists income beside expenses.
    expect(spentOn?.options).toEqual(['Expenses:Food', 'Income:Salary']);
    expect(spentOn?.id).toBe('recurring-account-0');
    expect(spentOn?.freeTextValue?.('Groceries')).toBe('Expenses:Groceries');
    expect(spentOn?.freeTextValue?.('Income:Bonus')).toBe('Income:Bonus');
    expect(paidFrom?.options).toEqual(['Assets:Bank']);
    expect(paidFrom?.freeTextValue?.('Blubank')).toBe('Assets:Blubank');
  });
});
