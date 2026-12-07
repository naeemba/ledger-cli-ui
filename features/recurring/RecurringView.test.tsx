import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import RecurringPostingLine from './RecurringPostingLine';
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
    const markup = renderToStaticMarkup(
      <RecurringView rows={[]} baseCurrency="USD" accounts={accounts} />
    );

    const [spentOn, paidFrom] = pickers;
    // A salary recurs too, so the entry line lists income beside expenses.
    expect(spentOn?.options).toEqual(['Expenses:Food', 'Income:Salary']);
    expect(spentOn?.id).toBe('recurring-account-0');
    // The picker is mocked away, so this `for` is the label's.
    expect(markup).toContain('for="recurring-account-0"');
    expect(markup).not.toContain('negative amount');
    expect(spentOn?.freeTextValue?.('Groceries')).toBe('Expenses:Groceries');
    expect(spentOn?.freeTextValue?.('Income:Bonus')).toBe('Income:Bonus');
    expect(paidFrom?.options).toEqual(['Assets:Bank']);
    expect(paidFrom?.freeTextValue?.('Blubank')).toBe('Assets:Blubank');
  });

  it('says income is entered negative once the entry line is an income account', () => {
    const line = (index: number, account: string) =>
      renderToStaticMarkup(
        <RecurringPostingLine
          index={index}
          posting={{ account, amount: '', currency: 'USD' }}
          accounts={[]}
          baseCurrency="USD"
          removable={false}
          onChange={() => {}}
          onRemove={() => {}}
        />
      );

    const income = line(0, 'Income:Salary');
    expect(income).toContain('Income is entered as a negative amount');
    expect(income).toContain('placeholder="-5000.00"');
    expect(line(0, 'Expenses:Rent')).not.toContain('negative amount');
  });
});
