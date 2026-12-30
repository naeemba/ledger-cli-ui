// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MonthlyCheckView from './MonthlyCheckView';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { typeIntoInput } from '@/lib/test-utils/typeIntoCombobox';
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

describe('MonthlyCheckView preview', () => {
  // Books counts virtual postings and an assignment does not, so 67 beside a
  // difference of 3 would not add up to the 100 typed.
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
        booksDate="2026-12-30"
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
      // All it holds is virtual, so ledger has no row for it.
      'Balance on 2026-12-30: USD 0',
    ]);
    expect(screen.getByText(/^Nothing is missing/).textContent).toBe(
      'Nothing is missing: every place you typed matches its balance on 2026-12-30.'
    );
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
});
