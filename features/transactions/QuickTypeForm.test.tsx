// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { QuickTypeForm } from './QuickTypeForm';
import { pickEditSurface } from './editSurface';
import type { DraftState } from './entry/draftReducer';
import { QUICK_ENTRY_SPECS } from './quickEntrySpecs';
import { Dialog } from '@/components/ui/dialog';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { typeIntoCombobox } from '@/lib/test-utils/typeIntoCombobox';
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

describe('QuickTypeForm, editing a fix-balance entry', () => {
  it('shows the account the difference went to and saves the one picked instead', async () => {
    const surface = pickEditSurface(
      Transaction.of('2026-12-30', 'Balance adjustment', 'none', '', [
        {
          account: 'Assets:Checking',
          amount: '',
          currency: '',
          assertion: { amount: '95', currency: 'USD' },
        },
        { account: 'Expenses:Fees:MovingMoney', amount: '', currency: '' },
      ])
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
});
