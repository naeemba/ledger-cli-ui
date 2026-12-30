// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import MonthlyCheckView from './MonthlyCheckView';
import DecimalMarkProvider from '@/components/DecimalMark';
import { DECIMALS_REFUSED } from '@/features/transactions/AmountInput.util';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { typeIntoInput } from '@/lib/test-utils/typeIntoCombobox';
import { screen } from '@testing-library/dom';

describe('MonthlyCheckView, read by a screen reader', () => {
  it("names the new place's commodity picker after its label", async () => {
    await renderInDom(
      <MonthlyCheckView
        balances={[]}
        accounts={['Assets:Checking']}
        feeAccount=""
        unexplainedAccount=""
      />
    );
    expect(screen.getByRole('combobox', { name: 'Commodity' })).toBeTruthy();
  });

  it('describes every amount with a decimal comma by one shared reason', async () => {
    await renderInDom(
      <DecimalMarkProvider mark=",">
        <MonthlyCheckView
          balances={[
            { account: 'Assets:Checking', commodity: 'USD', quantity: '100' },
            { account: 'Assets:Savings', commodity: 'USD', quantity: '200' },
          ]}
          accounts={[]}
          feeAccount=""
          unexplainedAccount=""
        />
      </DecimalMarkProvider>
    );
    const amounts = screen.getAllByLabelText<HTMLInputElement>(
      /^What the app shows for/
    );
    expect(amounts).toHaveLength(2);
    for (const amount of amounts) await typeIntoInput(amount, '12,50');

    const reason = screen.getByText(DECIMALS_REFUSED);
    for (const amount of amounts)
      expect(amount.getAttribute('aria-describedby')).toBe(reason.id);
  });
});
