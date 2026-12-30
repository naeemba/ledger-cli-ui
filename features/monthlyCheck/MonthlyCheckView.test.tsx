// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MonthlyCheckView from './MonthlyCheckView';
import type { LedgerAmount, MonthlyCheckPreview } from './monthlyCheck';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import {
  pickFromCombobox,
  typeIntoInput,
} from '@/lib/test-utils/typeIntoCombobox';
import { toISODate } from '@/utils/date';
import { fireEvent, screen } from '@testing-library/dom';

const previewMonthlyCheckAction = vi.hoisted(() => vi.fn());
const saveMonthlyCheckAction = vi.hoisted(() => vi.fn());
vi.mock('./actions', () => ({
  previewMonthlyCheckAction,
  saveMonthlyCheckAction,
}));
const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

describe('MonthlyCheckView, read by a screen reader', () => {
  it("names the new place's commodity picker after its label", async () => {
    await renderInDom(
      <MonthlyCheckView
        balances={[]}
        booksDate="2026-12-30"
        accounts={['Assets:Checking']}
        feeAccount=""
        unexplainedAccount=""
      />
    );
    expect(screen.getByRole('combobox', { name: 'Commodity' })).toBeTruthy();
  });
});

type Place = Omit<LedgerAmount, 'quantity'>;

const renderView = (balances: LedgerAmount[]) =>
  renderInDom(
    <MonthlyCheckView
      balances={balances}
      booksDate="2026-12-30"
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

  // Books counts virtual postings and an assignment does not, so 67 beside a
  // difference of 3 would not add up to the 100 typed.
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
      // All it holds is virtual, so ledger has no row for it.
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

describe('MonthlyCheckView date', () => {
  const dateField = () => screen.getByLabelText<HTMLInputElement>('Date');
  const click = (name: string) =>
    act(async () => fireEvent.click(screen.getByRole('button', { name })));

  beforeEach(async () => {
    vi.setSystemTime(new Date(2026, 11, 15));
    previewMonthlyCheckAction.mockResolvedValue({
      ok: true,
      date: '2026-11-30',
      before: [],
      differences: [],
      booked: [],
      gains: [],
    });
    saveMonthlyCheckAction.mockResolvedValue({ ok: true });
    await renderInDom(
      <MonthlyCheckView
        balances={[]}
        booksDate="2026-12-15"
        accounts={[]}
        feeAccount=""
        unexplainedAccount=""
      />
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts at today', () => {
    expect(dateField().value).toBe('2026-12-15');
  });

  it('loads the books of the picked date', async () => {
    await typeIntoInput(dateField(), '2026-11-30');
    expect(router.replace).toHaveBeenLastCalledWith('?date=2026-11-30', {
      scroll: false,
    });
  });

  it('previews and saves the check on the picked date', async () => {
    await typeIntoInput(dateField(), '2026-11-30');
    await click('Preview');
    expect(previewMonthlyCheckAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ date: '2026-11-30' })
    );
    await click('Save');
    expect(saveMonthlyCheckAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ date: '2026-11-30' })
    );
    expect(screen.getByText(/^Saved/).textContent).toContain('2026-11-30');
  });

  it('drops the preview when the date changes', async () => {
    await click('Preview');
    expect(screen.getByText(/^Nothing is missing/)).toBeTruthy();
    await typeIntoInput(dateField(), '2026-10-31');
    expect(screen.queryByText(/^Nothing is missing/)).toBeNull();
  });

  it('drops a preview that arrives after the date changed', async () => {
    const answer = await previewMonthlyCheckAction();
    const reply = Promise.withResolvers();
    previewMonthlyCheckAction.mockReturnValue(reply.promise);
    await click('Preview');
    await typeIntoInput(dateField(), '2026-10-31');
    await act(async () => reply.resolve(answer));
    expect(screen.queryByText(/^Nothing is missing/)).toBeNull();
  });
});
