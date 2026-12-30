// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DECIMALS_REFUSED } from './AmountInput.util';
import { QuickTypeForm } from './QuickTypeForm';
import { pickEditSurface } from './editSurface';
import { getFixBalancePreview } from './entry/actions/getFixBalancePreview';
import type { DraftState } from './entry/draftReducer';
import { QUICK_ENTRY_SPECS } from './quickEntrySpecs';
import DecimalMarkProvider from '@/components/DecimalMark';
import { Dialog } from '@/components/ui/dialog';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import {
  typeIntoCombobox,
  typeIntoInput,
} from '@/lib/test-utils/typeIntoCombobox';
import { Transaction } from '@/lib/transactions/model';
import { screen } from '@testing-library/dom';

vi.mock('./entry/actions/getFixBalancePreview', () => ({
  getFixBalancePreview: vi.fn().mockResolvedValue(null),
}));

describe('QuickTypeForm, read by a screen reader', () => {
  it('names the date field after its label', async () => {
    await renderInDom(
      <Dialog open>
        <QuickTypeForm
          spec={QUICK_ENTRY_SPECS[0]}
          accounts={[]}
          defaultCurrency="USD"
          onSave={vi.fn()}
          onDone={vi.fn()}
        />
      </Dialog>
    );
    expect(screen.getByLabelText('Date').getAttribute('type')).toBe('date');
  });
});

describe('QuickTypeForm, in a journal that writes decimals with a comma', () => {
  it('says why it refuses to save an amount with decimals', async () => {
    const onSave = vi.fn();
    await renderInDom(
      <DecimalMarkProvider mark=",">
        <Dialog open>
          <QuickTypeForm
            spec={QUICK_ENTRY_SPECS[0]}
            accounts={[]}
            defaultCurrency="USD"
            onSave={onSave}
            onDone={vi.fn()}
          />
        </Dialog>
      </DecimalMarkProvider>
    );
    await typeIntoInput(screen.getByLabelText('Amount'), '12,50');
    await act(async () => screen.getByRole('button', { name: 'Save' }).click());
    // The field shows the reason in a span of its own; the save's is a paragraph.
    expect(screen.getByText(DECIMALS_REFUSED, { selector: 'p' })).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('QuickTypeForm, editing a fix-balance entry', () => {
  const uid = '01ARZ3NDEKTSV4RRFFQ69G5FAB';
  const renderSavedFix = async () => {
    const surface = pickEditSurface(
      Transaction.of(
        '2026-12-30',
        'Balance adjustment',
        'none',
        '',
        [
          {
            account: 'Assets:Checking',
            amount: '',
            currency: '',
            assertion: { amount: '95', currency: 'USD' },
          },
          { account: 'Expenses:Fees:MovingMoney', amount: '', currency: '' },
        ],
        uid
      )
    );
    if (surface.kind !== 'type') throw new Error('expected a type form');
    const onSave = vi.fn(async (_draft: DraftState) => ({ ok: true }));
    await renderInDom(
      <Dialog open>
        <QuickTypeForm
          spec={surface.spec}
          initialFields={surface.fields}
          accounts={['Assets:Checking', 'Expenses:Fees:Bank']}
          defaultCurrency="USD"
          onSave={onSave}
          onDone={vi.fn()}
        />
      </Dialog>
    );
    return onSave;
  };

  it('shows the account the difference went to and saves the one picked instead', async () => {
    const onSave = await renderSavedFix();
    const picker = screen.getByRole('combobox', { name: 'Difference goes to' });
    expect(picker.textContent).toBe('Expenses:Fees:MovingMoney');

    const [row] = await typeIntoCombobox(picker, 'Expenses:Fees:Bank');
    await act(async () => row.click());
    await act(async () => screen.getByRole('button', { name: 'Save' }).click());
    expect(onSave.mock.calls[0]?.[0].postings[1]).toEqual({
      account: 'Expenses:Fees:Bank',
      amount: '',
      currency: '',
    });
  });

  it('previews the saved entry by its uid and date', async () => {
    await renderSavedFix();
    await act(() =>
      vi.waitFor(() =>
        expect(getFixBalancePreview).toHaveBeenCalledWith({
          account: 'Assets:Checking',
          targetAmount: '95',
          targetCurrency: 'USD',
          date: '2026-12-30',
          editedUid: uid,
        })
      )
    );
  });
});
