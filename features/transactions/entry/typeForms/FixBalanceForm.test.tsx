// @vitest-environment happy-dom
// features/transactions/entry/typeForms/FixBalanceForm.test.tsx
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { getFixBalancePreview } from '../actions/getFixBalancePreview';
import { initDraft } from '../draftReducer';
import { FixBalanceForm } from './FixBalanceForm';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { Transaction } from '@/lib/transactions/model';

vi.mock('../actions/getFixBalancePreview', () => ({
  getFixBalancePreview: vi.fn().mockResolvedValue(null),
}));

const html = (node: React.ReactNode) => renderToStaticMarkup(node);

describe('FixBalanceForm', () => {
  it('renders account and target fields for a fresh draft', () => {
    const out = html(
      <FixBalanceForm
        draft={initDraft({ date: '2026-06-29' }, 'USD')}
        dispatch={() => {}}
        accounts={['Assets:Cash']}
        payees={[]}
        defaultCurrency="USD"
      />
    );
    expect(out).toContain('Account');
    expect(out).toContain('Target');
  });

  it('previews a saved entry by its uid and date', async () => {
    const uid = '01ARZ3NDEKTSV4RRFFQ69G5FAB';
    await renderInDom(
      <FixBalanceForm
        draft={Transaction.of(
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
            { account: 'Equity:Adjustments', amount: '', currency: '' },
          ],
          uid
        )}
        dispatch={() => {}}
        accounts={['Assets:Checking']}
        payees={[]}
        defaultCurrency="USD"
      />
    );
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
