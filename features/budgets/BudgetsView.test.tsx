// @vitest-environment happy-dom
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import BudgetsView from './BudgetsView';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

vi.mock('./actions/createBudget', () => ({
  createBudgetAction: async () => ({ ok: true }) as never,
}));
vi.mock('./actions/deleteBudget', () => ({
  deleteBudgetAction: async () => ({ ok: true }) as never,
}));

// Each account picker's props, in render order: its "Use …" row only exists
// once the popup is open and typed into.
const { pickers } = vi.hoisted(() => ({
  pickers: [] as {
    id?: string;
    value?: string;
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
  currencyPickers: [] as { id?: string; value?: string }[],
}));
vi.mock('@/components/CommodityCombobox', () => ({
  default: (props: (typeof currencyPickers)[number]) => {
    currencyPickers.push(props);
    return null;
  },
}));

const html = (node: React.ReactNode) => renderToStaticMarkup(node);

const emptyReport = { month: [], yearToDate: [], unbudgeted: [] };

const NO_EXPENSE_YET = { account: '', commodity: '' };

describe('BudgetsView', () => {
  it('renders one delete button per uid even when two lines share an account', () => {
    const report = {
      month: [
        {
          account: 'Expenses:Groceries',
          actual: '100 USD',
          budgeted: '500 USD',
          difference: '400 USD',
          usedRatio: 0.2,
        },
      ],
      yearToDate: [],
      unbudgeted: [],
    };

    const lines = [
      {
        uid: 'uid-1',
        fingerprint: 'fp-1',
        period: 'every 1 month',
        postings: [
          { account: 'Expenses:Groceries', amount: '300', currency: 'USD' },
          { account: 'Assets:Checking', amount: '', currency: '' },
        ],
      },
      {
        uid: 'uid-2',
        fingerprint: 'fp-2',
        period: 'every 1 month',
        postings: [
          { account: 'Expenses:Groceries', amount: '200', currency: 'USD' },
          { account: 'Assets:Checking', amount: '', currency: '' },
        ],
      },
    ];

    const out = html(
      <BudgetsView
        report={report as any}
        lines={lines}
        baseCurrency="USD"
        paidFrom={NO_EXPENSE_YET}
        accounts={[]}
      />
    );

    const deleteButtonCount = (
      out.match(/aria-label="Delete budget line uid-/g) ?? []
    ).length;
    expect(deleteButtonCount).toBe(2);
    expect(out).toContain('Delete budget line uid-1');
    expect(out).toContain('Delete budget line uid-2');
  });

  it('creates a typed budget account under Expenses and a typed payer under Assets', () => {
    pickers.length = 0;
    const accounts = ['Expenses:Food', 'Assets:Bank', 'Expenses:Rent'];
    const markup = html(
      <BudgetsView
        report={emptyReport}
        lines={[]}
        baseCurrency="USD"
        paidFrom={NO_EXPENSE_YET}
        accounts={accounts}
      />
    );

    const [spentOn, paidFrom] = pickers;
    expect(spentOn?.options).toEqual(['Expenses:Food', 'Expenses:Rent']);
    // The picker is mocked away, so this `for` is the label's.
    expect(spentOn?.id).toBe('budget-account-0');
    expect(markup).toContain('for="budget-account-0"');
    expect(spentOn?.freeTextValue?.('Groceries')).toBe('Expenses:Groceries');
    expect(paidFrom?.options).toEqual(['Assets:Bank']);
    expect(paidFrom?.freeTextValue?.('Blubank')).toBe('Assets:Blubank');
  });

  it('opens on the account the last expense was paid from and its commodity', () => {
    pickers.length = 0;
    currencyPickers.length = 0;
    html(
      <BudgetsView
        report={emptyReport}
        lines={[]}
        baseCurrency="USD"
        paidFrom={{ account: 'Assets:Bank:Blubank', commodity: 'KIRT' }}
        accounts={['Expenses:Food', 'Assets:Bank:Blubank']}
      />
    );

    expect(pickers.map((picker) => picker.value)).toEqual([
      '',
      'Assets:Bank:Blubank',
    ]);
    expect(currencyPickers[0]?.value).toBe('KIRT');
  });

  it('opens on an account the journal has, not one it lacks', () => {
    pickers.length = 0;
    html(
      <BudgetsView
        report={emptyReport}
        lines={[]}
        baseCurrency="USD"
        paidFrom={NO_EXPENSE_YET}
        accounts={['Expenses:Food', 'Assets:Bank:Blubank']}
      />
    );

    expect(pickers[1]?.value).toBe('Assets:Bank:Blubank');
  });

  it('takes an amount and a currency on the allowance line only', () => {
    currencyPickers.length = 0;
    const markup = html(
      <BudgetsView
        report={emptyReport}
        lines={[]}
        baseCurrency="USD"
        paidFrom={NO_EXPENSE_YET}
        accounts={[]}
      />
    );

    // The paying line's amount is worked out, in the allowance's currency.
    expect(currencyPickers.map((picker) => picker.id)).toEqual([
      'budget-currency-0',
    ]);
    expect(markup).toContain('for="budget-currency-0"');
    expect(markup).toContain('placeholder="Worked out"');
    const amountInput = (index: number) =>
      markup.match(
        new RegExp(`<input[^>]*id="budget-amount-${index}"[^>]*>`)
      )?.[0];
    expect(amountInput(1)).toContain('disabled=""');
    expect(amountInput(0)).not.toContain('disabled=""');
  });

  it('lists a budget line saved earlier with two paying lines, with its delete button', () => {
    const markup = html(
      <BudgetsView
        report={emptyReport}
        lines={[
          {
            uid: 'uid-split',
            fingerprint: 'fp-split',
            period: 'every 1 month',
            postings: [
              { account: 'Expenses:Groceries', amount: '500', currency: 'USD' },
              { account: 'Assets:Checking', amount: '-300', currency: 'USD' },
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
      'Expenses:Groceries USD 500 → Assets:Checking USD -300 → Assets:Cash USD -200'
    );
    expect(markup).toContain('Delete budget line uid-split');
  });
});

describe('BudgetsView, read by a screen reader', () => {
  it('names the unit and start date beside the count, which holds the "Repeats" label', async () => {
    await renderInDom(
      <BudgetsView
        report={emptyReport}
        lines={[]}
        baseCurrency="USD"
        paidFrom={NO_EXPENSE_YET}
        accounts={[]}
      />
    );
    expect(screen.getByRole('spinbutton', { name: 'Repeats' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Repeat unit' })).toBeTruthy();
    expect(screen.getByLabelText('Start date')).toBeTruthy();
  });
});

describe('BudgetsView, typed into', () => {
  it('selects the repeat count on focus, so typing replaces the 1 it starts with', async () => {
    await renderInDom(
      <BudgetsView
        report={emptyReport}
        lines={[]}
        baseCurrency="USD"
        paidFrom={NO_EXPENSE_YET}
        accounts={[]}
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
