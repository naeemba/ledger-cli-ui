// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import MonthlyCheckView from './MonthlyCheckView';
import type { LedgerAmount, MonthlyCheckPreview } from './monthlyCheck';
import DecimalMarkProvider from '@/components/DecimalMark';
import { DECIMALS_REFUSED } from '@/features/transactions/AmountInput.util';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import {
  pickFromCombobox,
  typeIntoInput,
} from '@/lib/test-utils/typeIntoCombobox';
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

type Place = Omit<LedgerAmount, 'quantity'>;

const renderView = (balances: LedgerAmount[]) =>
  renderInDom(
    <MonthlyCheckView
      balances={balances}
      accounts={['Assets:Bank']}
      feeAccount=""
      unexplainedAccount=""
    />
  );

const amountInput = ({ account, commodity }: Place) =>
  screen.getByLabelText<HTMLInputElement>(
    `What the app shows for ${account} in ${commodity}`
  );

const pick = (name: string, text: string) =>
  pickFromCombobox(screen.getByRole('combobox', { name }), text);

const addPlace = async ({ account, commodity }: Place) => {
  await pick('Add a place', account);
  await pick('Commodity', commodity);
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Add row' }))
  );
};

const showPreview = async (answer: Partial<MonthlyCheckPreview>) => {
  previewMonthlyCheckAction.mockResolvedValue({
    ok: true,
    date: '2026-12-30',
    before: [],
    differences: [],
    booked: [],
    gains: [],
    ...answer,
  });
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
  );
};

const balanceLines = () =>
  screen.getAllByText(/^Balance on/).map((line) => line.textContent);

describe('MonthlyCheckView preview', () => {
  const wallet = { account: 'Assets:Wallet', commodity: 'USDT' };
  const exchange = { account: 'Assets:Exchange', commodity: 'USDT' };
  const cash = { account: 'Assets:Cash', commodity: 'USD' };
  const bank = { account: 'Assets:Bank', commodity: 'USD' };

  // Books counts the rent due next month and the check does not, so 67 beside
  // a difference of 3 would not add up to the 100 typed.
  it('shows the balance on the day beside each place typed', async () => {
    await renderView([
      { ...wallet, quantity: '67' },
      { ...cash, quantity: '10' },
      { ...bank, quantity: '50' },
    ]);
    await typeIntoInput(amountInput(wallet), '100');
    await typeIntoInput(amountInput(cash), '0');
    await showPreview({
      before: [
        { ...wallet, quantity: '97' },
        { ...bank, quantity: '50' },
      ],
      differences: [{ ...wallet, quantity: '3' }],
    });
    expect(balanceLines()).toEqual([
      'Balance on 2026-12-30: USDT 97',
      // Everything it holds comes later, so ledger has no row for it yet.
      'Balance on 2026-12-30: USD 0',
    ]);
  });

  it('says nothing is missing when no place differs', async () => {
    const balances = [{ ...wallet, quantity: '100' }];
    await renderView(balances);
    await typeIntoInput(amountInput(wallet), '100');
    await showPreview({ before: balances });
    expect(screen.getByText(/^Nothing is missing/).textContent).toBe(
      'Nothing is missing: every place you typed matches its balance on 2026-12-30.'
    );
    expect(screen.queryByText(/differences cancel out/)).toBeNull();
  });

  it('says the differences cancel out when none goes to an expense account', async () => {
    const balances = [
      { ...wallet, quantity: '100' },
      { ...exchange, quantity: '100' },
    ];
    await renderView(balances);
    await typeIntoInput(amountInput(wallet), '50');
    await typeIntoInput(amountInput(exchange), '150');
    await showPreview({
      before: balances,
      differences: [
        { ...wallet, quantity: '-50' },
        { ...exchange, quantity: '50' },
      ],
    });
    expect(
      screen.getByText(
        'The differences cancel out, so nothing goes to an expense account.'
      )
    ).toBeTruthy();
    expect(screen.queryByText(/Nothing is missing/)).toBeNull();
  });

  it('shows a balance of 0 for an added place the books do not hold', async () => {
    await renderView([]);
    await addPlace(bank);
    await typeIntoInput(amountInput(bank), '500');
    await showPreview({ differences: [{ ...bank, quantity: '500' }] });
    expect(balanceLines()).toEqual(['Balance on 2026-12-30: USD 0']);
  });

  // ledger answers for AUD, so a 0 on the AU$ row would hide the 290 held.
  it("shows no balance or difference for a place added under a commodity's alias", async () => {
    const held = { account: 'Assets:Bank', commodity: 'AUD', quantity: '290' };
    const alias = { account: 'Assets:Bank', commodity: 'AU$' };
    await renderView([held]);
    await addPlace(alias);
    await typeIntoInput(amountInput(alias), '300');
    await showPreview({
      before: [held],
      differences: [{ ...held, quantity: '10' }],
      booked: [
        {
          account: 'Expenses:Unexplained',
          commodity: 'AUD',
          quantity: '-10',
        },
      ],
    });
    // The row is as empty before the answer arrives.
    expect(screen.getByText(/^Goes to/)).toBeTruthy();
    const row = amountInput(alias).closest('tr')!;
    expect(row.textContent).not.toContain('Balance on');
    expect(row.textContent).not.toContain('Difference');
  });
});
