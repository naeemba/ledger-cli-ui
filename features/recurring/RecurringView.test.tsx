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
// The currency picker's props, for the same reason.
const { currencyPickers } = vi.hoisted(() => ({
  currencyPickers: [] as { id?: string; onFreeText?: (raw: string) => void }[],
}));
vi.mock('@/components/CommodityCombobox', () => ({
  default: (props: (typeof currencyPickers)[number]) => {
    currencyPickers.push(props);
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
    expect(spentOn?.freeTextValue?.('Groceries')).toBe('Expenses:Groceries');
    expect(spentOn?.freeTextValue?.('Income:Bonus')).toBe('Income:Bonus');
    expect(paidFrom?.options).toEqual(['Assets:Bank']);
    expect(paidFrom?.freeTextValue?.('Blubank')).toBe('Assets:Blubank');
  });

  it('takes no amount on the account an income entry is paid into', () => {
    const line = (amountDerived: boolean) =>
      renderToStaticMarkup(
        <RecurringPostingLine
          index={1}
          posting={{ account: 'Assets:Bank', amount: '40', currency: 'USD' }}
          accounts={[]}
          // Leaves the amount field the only thing that can be disabled.
          removable
          amountDerived={amountDerived}
          onChange={() => {}}
          onRemove={() => {}}
        />
      );

    currencyPickers.length = 0;
    expect(line(true)).toContain('disabled=""');
    // Nor a currency: the amount is in the income's.
    expect(currencyPickers).toHaveLength(0);
    line(false);
    expect(currencyPickers).toHaveLength(1);
    expect(line(true)).not.toContain('value="40"');
    expect(line(false)).toContain('value="40"');
    expect(line(false)).not.toContain('disabled=""');
  });

  it('saves a currency typed in lowercase as the uppercase commodity', () => {
    currencyPickers.length = 0;
    const onChange = vi.fn();
    const markup = renderToStaticMarkup(
      <RecurringPostingLine
        index={0}
        posting={{ account: 'Expenses:Rent', amount: '5000', currency: 'USD' }}
        accounts={[]}
        removable={false}
        onChange={onChange}
        onRemove={() => {}}
      />
    );

    expect(currencyPickers[0]?.id).toBe('recurring-currency-0');
    expect(markup).toContain('for="recurring-currency-0"');
    currencyPickers[0]?.onFreeText?.('usd');
    expect(onChange).toHaveBeenCalledWith({ currency: 'USD' });
  });
});
