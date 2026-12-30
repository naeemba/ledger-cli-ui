// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import MonthlyCheckView from './MonthlyCheckView';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { typeIntoInput } from '@/lib/test-utils/typeIntoCombobox';
import { fireEvent, screen } from '@testing-library/dom';

const previewMonthlyCheckAction = vi.hoisted(() => vi.fn());
vi.mock('./actions', () => ({
  previewMonthlyCheckAction,
  saveMonthlyCheckAction: vi.fn(),
}));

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
});

describe('MonthlyCheckView preview', () => {
  // Books counts the rent due next month and the check does not, so 67 beside
  // a difference of 3 would not add up to the 100 typed.
  it('shows the balance on the day beside each place typed', async () => {
    const wallet = { account: 'Assets:Wallet', commodity: 'USDT' };
    const cash = { account: 'Assets:Cash', commodity: 'USD' };
    const bank = { account: 'Assets:Bank', commodity: 'USD' };
    previewMonthlyCheckAction.mockResolvedValue({
      ok: true,
      date: '2026-12-30',
      before: [
        { ...wallet, quantity: '97' },
        { ...bank, quantity: '50' },
      ],
      differences: [{ ...wallet, quantity: '3' }],
      booked: [],
      gains: [],
    });
    await renderInDom(
      <MonthlyCheckView
        balances={[
          { ...wallet, quantity: '67' },
          { ...cash, quantity: '10' },
          { ...bank, quantity: '50' },
        ]}
        accounts={[]}
        feeAccount=""
        unexplainedAccount=""
      />
    );
    await typeIntoInput(
      screen.getByLabelText<HTMLInputElement>(
        'What the app shows for Assets:Wallet in USDT'
      ),
      '100'
    );
    await typeIntoInput(
      screen.getByLabelText<HTMLInputElement>(
        'What the app shows for Assets:Cash in USD'
      ),
      '0'
    );
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    );
    expect(
      screen.getAllByText(/^Balance on/).map((line) => line.textContent)
    ).toEqual([
      'Balance on 2026-12-30: USDT 97',
      // Everything it holds comes later, so ledger has no row for it yet.
      'Balance on 2026-12-30: USD 0',
    ]);
    expect(screen.getByText(/^Nothing is missing/).textContent).toBe(
      'Nothing is missing: every place you typed matches its balance on 2026-12-30.'
    );
  });
});
