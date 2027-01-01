// @vitest-environment happy-dom
import { act } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MonthlyCheckView from './MonthlyCheckView';
import type { MonthlyCheckPreview } from './monthlyCheck';
import DecimalMarkProvider from '@/components/DecimalMark';
import { DECIMALS_REFUSED } from '@/features/transactions/AmountInput.util';
import type { LedgerAmount } from '@/lib/balance/ledgerAmounts';
import { mountInDom, renderInDom } from '@/lib/test-utils/renderInDom';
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
        checkable
        booksDate="2026-12-30"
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
          checkable
          booksDate="2026-12-15"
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
      checkable
      booksDate="2026-12-30"
      pickedDate="2026-12-30"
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
    unbookable: [],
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

  // The view starts at the browser's today, and offers no check until the
  // books of that day load.
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 30), toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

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

  it('warns of a gap ledger cannot book instead of calling it a match', async () => {
    const coin = { account: 'Assets:Wallet', commodity: 'BTC' };
    const balances = [{ ...coin, quantity: '0.91' }];
    await renderView(balances);
    await typeIntoInput(amountInput(coin), '0.906');
    await showPreview({
      before: balances,
      unbookable: [{ ...coin, quantity: '-0.004' }],
    });
    expect(screen.queryByText(/^Nothing is missing/)).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('BTC -0.004');
    expect(amountInput(coin).closest('tr')?.textContent).toContain(
      'Difference -0.004'
    );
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
  const bank = { account: 'Assets:Bank', commodity: 'USD', quantity: '140' };
  const pause = () => act(async () => vi.advanceTimersByTime(300));
  const viewOn = (booksDate: string, pickedDate?: string, checkable = true) => (
    <MonthlyCheckView
      balances={[bank]}
      checkable={checkable}
      booksDate={booksDate}
      pickedDate={pickedDate}
      accounts={[]}
      feeAccount=""
      unexplainedAccount=""
    />
  );
  const answer = {
    ok: true,
    date: '2026-11-30',
    before: [],
    differences: [],
    booked: [],
    gains: [],
    unbookable: [],
  };

  beforeEach(() => {
    vi.useFakeTimers({
      now: new Date(2026, 11, 15),
      toFake: ['Date', 'setTimeout', 'clearTimeout'],
    });
    router.replace.mockClear();
    previewMonthlyCheckAction.mockResolvedValue(answer);
    saveMonthlyCheckAction.mockResolvedValue({ ok: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts at today', async () => {
    await renderInDom(viewOn('2026-12-15'));
    await pause();
    expect(dateField().value).toBe('2026-12-15');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("loads the owner's today when the server is on another day", async () => {
    await renderInDom(viewOn('2026-12-14'));
    await pause();
    expect(dateField().value).toBe('2026-12-15');
    expect(router.replace).toHaveBeenLastCalledWith('?date=2026-12-15', {
      scroll: false,
    });
  });

  it('first renders the day the server did', () => {
    const page = renderToString(viewOn('2026-12-14'));
    expect(page).toContain('value="2026-12-14"');
    expect(page).toContain('140');
  });

  it('goes back to today when the address loses its day', async () => {
    const { rerender } = await mountInDom(viewOn('2026-11-30', '2026-11-30'));
    expect(dateField().value).toBe('2026-11-30');
    await rerender(viewOn('2026-12-15'));
    await pause();
    expect(dateField().value).toBe('2026-12-15');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('returns to a picked day with the Back button', async () => {
    const picked = viewOn('2026-11-30', '2026-11-30');
    const { rerender } = await mountInDom(viewOn('2026-12-15'));
    await typeIntoInput(dateField(), '2026-11-30');
    await pause();
    await rerender(picked);
    await rerender(viewOn('2026-12-15'));
    router.replace.mockClear();
    await rerender(picked);
    await pause();
    expect(dateField().value).toBe('2026-11-30');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('keeps the day being typed when the one before it arrives', async () => {
    const { rerender } = await mountInDom(viewOn('2026-12-15'));
    await typeIntoInput(dateField(), '2026-11-30');
    await pause();
    await typeIntoInput(dateField(), '2026-10-31');
    await rerender(viewOn('2026-11-30', '2026-11-30'));
    expect(dateField().value).toBe('2026-10-31');
  });

  it('loads the books of the picked date, and shows no others meanwhile', async () => {
    await renderInDom(viewOn('2026-12-15'));
    expect(screen.getByText('140')).toBeTruthy();
    await typeIntoInput(dateField(), '2026-11-30');
    expect(screen.queryByText('140')).toBeNull();
    await pause();
    expect(router.replace).toHaveBeenLastCalledWith('?date=2026-11-30', {
      scroll: false,
    });
  });

  it('asks again for the picked day when its load ends without it', async () => {
    const load = Promise.withResolvers<void>();
    router.replace.mockReturnValueOnce(load.promise);
    await renderInDom(viewOn('2026-12-15'));
    await typeIntoInput(dateField(), '2026-11-30');
    await pause();
    await pause();
    expect(router.replace).toHaveBeenCalledTimes(1);
    await act(async () => load.resolve());
    await pause();
    expect(router.replace.mock.calls).toEqual([
      ['?date=2026-11-30', { scroll: false }],
      ['?date=2026-11-30', { scroll: false }],
    ]);
  });

  it('loads once for a year typed digit by digit', async () => {
    await renderInDom(viewOn('2026-11-30', '2026-11-30'));
    for (const year of ['0002', '0020', '0202', '2025'])
      await typeIntoInput(dateField(), `${year}-11-30`);
    await pause();
    expect(router.replace.mock.calls).toEqual([
      ['?date=2025-11-30', { scroll: false }],
    ]);
  });

  it('does not load a year ledger cannot read', async () => {
    await renderInDom(viewOn('2026-11-30', '2026-11-30'));
    await typeIntoInput(dateField(), '0202-11-30');
    await pause();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each(['', '0202-11-30'])(
    'asks for a date it can read, not "%s"',
    async (date) => {
      await renderInDom(viewOn('2026-11-30', '2026-11-30'));
      expect(screen.queryByText(/^Enter a date/)).toBeNull();
      await typeIntoInput(dateField(), date);
      expect(screen.queryByText(/^Enter a date/)).toBeNull();
      await pause();
      expect(screen.getByText(/^Enter a date/)).toBeTruthy();
      expect(screen.queryByText('…')).toBeNull();
    }
  );

  it('previews and saves the check on the picked date', async () => {
    await renderInDom(viewOn('2026-11-30', '2026-11-30'));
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

  it('offers no check for a day it cannot be dated on', async () => {
    await renderInDom(viewOn('2026-11-30', '2026-11-30', false));
    expect(screen.getByRole('alert').textContent).toContain(
      "2026-11-30 can't be checked"
    );
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('offers no check while the picked day loads', async () => {
    await renderInDom(viewOn('2026-12-15'));
    await typeIntoInput(dateField(), '2026-11-30');
    const buttons = ['Preview', 'Save'].map((name) =>
      screen.getByRole<HTMLButtonElement>('button', { name })
    );
    expect(buttons.map((button) => button.disabled)).toEqual([true, true]);
  });

  it('drops the preview when the date changes', async () => {
    await renderInDom(viewOn('2026-11-30', '2026-11-30'));
    await click('Preview');
    expect(screen.getByText(/^Nothing is missing/)).toBeTruthy();
    await typeIntoInput(dateField(), '2026-10-31');
    expect(screen.queryByText(/^Nothing is missing/)).toBeNull();
  });

  it('drops a preview that arrives after the date changed', async () => {
    await renderInDom(viewOn('2026-11-30', '2026-11-30'));
    const reply = Promise.withResolvers();
    previewMonthlyCheckAction.mockReturnValue(reply.promise);
    await click('Preview');
    await typeIntoInput(dateField(), '2026-10-31');
    await act(async () => reply.resolve(answer));
    expect(screen.queryByText(/^Nothing is missing/)).toBeNull();
  });
});
