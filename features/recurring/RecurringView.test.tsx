// @vitest-environment happy-dom
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import RecurringPostingLine from './RecurringPostingLine';
import RecurringView from './RecurringView';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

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

const NO_EXPENSE_YET = { account: '', commodity: '' };

describe('RecurringView', () => {
  it('creates a typed entry account under Expenses and a typed payer under Assets', () => {
    const accounts = ['Expenses:Food', 'Assets:Bank', 'Income:Salary'];
    const markup = renderToStaticMarkup(
      <RecurringView
        rows={[]}
        baseCurrency="USD"
        accounts={accounts}
        paidFrom={NO_EXPENSE_YET}
      />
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

  it('takes no amount or currency on a line whose amount is worked out', () => {
    const line = (amountDerived: boolean) =>
      renderToStaticMarkup(
        <RecurringPostingLine
          index={1}
          posting={{ account: 'Assets:Bank', amount: '40', currency: 'USD' }}
          accounts={[]}
          accountPlaceholder="Paid from, e.g. Checking"
          amountDerived={amountDerived}
          onChange={() => {}}
          // A removable line leaves the amount the only thing disabled.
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
    // The emptied currency column is a gap on a phone, so it goes there.
    expect(line(true)).toContain('hidden sm:block');
    expect(line(false)).not.toContain('hidden sm:block');
  });

  it('creates a name typed on an added line under Expenses, and offers every account', () => {
    pickers.length = 0;
    renderToStaticMarkup(
      <RecurringPostingLine
        index={2}
        posting={{ account: '', amount: '', currency: 'USD' }}
        accounts={['Expenses:Food', 'Assets:Bank', 'Income:Salary']}
        accountPlaceholder="Deduction, e.g. Tax"
        onChange={() => {}}
        onRemove={() => {}}
      />
    );

    expect(pickers[0]?.options).toEqual([
      'Assets:Bank',
      'Income:Salary',
      'Expenses:Food',
    ]);
    expect(pickers[0]?.freeTextValue?.('Tax')).toBe('Expenses:Tax');
  });

  it('lists an entry saved earlier with two paying lines, with its delete button', () => {
    const markup = renderToStaticMarkup(
      <RecurringView
        rows={[
          {
            uid: 'uid-1',
            period: 'every 1 months from 2026/01/05',
            fingerprint: 'fp-1',
            nextDue: '2026-02-05',
            postings: [
              { account: 'Expenses:Rent', amount: '900', currency: 'USD' },
              { account: 'Assets:Checking', amount: '-700', currency: 'USD' },
              { account: 'Assets:Cash', amount: '-200', currency: 'USD' },
            ],
          },
        ]}
        baseCurrency="USD"
        paidFrom={NO_EXPENSE_YET}
        accounts={[]}
      />
    );

    expect(markup).toContain(
      'Expenses:Rent USD 900 → Assets:Checking USD -700 → Assets:Cash USD -200'
    );
    expect(markup).toContain(
      'aria-label="Delete recurring every 1 months from 2026/01/05"'
    );
  });

  it('saves a currency typed in lowercase as the uppercase commodity', () => {
    currencyPickers.length = 0;
    const onChange = vi.fn();
    const markup = renderToStaticMarkup(
      <RecurringPostingLine
        index={0}
        posting={{ account: 'Expenses:Rent', amount: '5000', currency: 'USD' }}
        accounts={[]}
        accountPlaceholder="e.g. Netflix or Salary"
        onChange={onChange}
        onRemove={null}
      />
    );

    expect(currencyPickers[0]?.id).toBe('recurring-currency-0');
    expect(markup).toContain('for="recurring-currency-0"');
    currencyPickers[0]?.onFreeText?.('usd');
    expect(onChange).toHaveBeenCalledWith({ currency: 'USD' });
  });
});

describe('RecurringView, read by a screen reader', () => {
  it('names the unit and start date beside the count, which holds the "Repeats" label', async () => {
    await renderInDom(
      <RecurringView
        rows={[]}
        baseCurrency="USD"
        accounts={[]}
        paidFrom={NO_EXPENSE_YET}
      />
    );
    expect(screen.getByRole('spinbutton', { name: 'Repeats' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Repeat unit' })).toBeTruthy();
    expect(screen.getByLabelText('Start date')).toBeTruthy();
  });
});

describe('RecurringView, typed into', () => {
  it('selects the repeat count on focus, so typing replaces the 1 it starts with', async () => {
    await renderInDom(
      <RecurringView
        rows={[]}
        baseCurrency="USD"
        accounts={[]}
        paidFrom={NO_EXPENSE_YET}
      />
    );
    const count = screen.getByLabelText<HTMLInputElement>('Repeats');
    expect(count.value).toBe('1');
    // A number input reports no selection to read back, so watch the call.
    const select = vi.spyOn(count, 'select');

    act(() => count.focus());

    expect(select).toHaveBeenCalled();
  });
});
