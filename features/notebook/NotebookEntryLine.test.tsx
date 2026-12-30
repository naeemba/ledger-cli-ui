// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import NotebookEntryLine from './NotebookEntryLine';
import DecimalMarkProvider from '@/components/DecimalMark';
import { DECIMALS_REFUSED } from '@/features/transactions/AmountInput.util';
import { saveNewTransaction } from '@/features/transactions/saveNewTransaction';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { typeIntoInput } from '@/lib/test-utils/typeIntoCombobox';
import { screen } from '@testing-library/dom';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/features/transactions/saveNewTransaction', () => ({
  saveNewTransaction: vi.fn(),
}));

describe('NotebookEntryLine, read by a screen reader', () => {
  it('names every picker after its label', async () => {
    await renderInDom(
      <NotebookEntryLine
        accounts={['Assets:Bank', 'Expenses:Food']}
        base="USD"
        chips={[]}
        paidFrom={{ account: '', commodity: '' }}
      />
    );
    for (const name of ['Currency', 'What for', 'Paid from'])
      expect(screen.getByRole('combobox', { name })).toBeTruthy();
  });
});

describe('NotebookEntryLine, in a journal that writes decimals with a comma', () => {
  it('says why it refuses to save an amount with decimals', async () => {
    await renderInDom(
      <DecimalMarkProvider mark=",">
        <NotebookEntryLine
          accounts={['Assets:Bank', 'Expenses:Food']}
          base="USD"
          chips={[]}
          paidFrom={{ account: '', commodity: '' }}
        />
      </DecimalMarkProvider>
    );
    await typeIntoInput(screen.getByLabelText('Amount'), '12,50');
    await act(async () => screen.getByRole('button', { name: 'Save' }).click());
    expect(screen.getByRole('alert').textContent).toBe(DECIMALS_REFUSED);
    expect(saveNewTransaction).not.toHaveBeenCalled();
  });
});
