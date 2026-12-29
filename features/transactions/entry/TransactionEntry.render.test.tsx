// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import TransactionEntry from './TransactionEntry';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import {
  typeIntoCombobox,
  typeIntoInput,
} from '@/lib/test-utils/typeIntoCombobox';
import type { PostingDraft } from '@/lib/transactions/schema';
import { screen } from '@testing-library/dom';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('./actions/getFixBalancePreview', () => ({
  getFixBalancePreview: vi.fn().mockResolvedValue(null),
}));

const renderOnTypes = (postings: PostingDraft[]) =>
  renderInDom(
    <TransactionEntry
      accounts={['Assets:Checking', 'Expenses:Fees:MovingMoney']}
      payees={[]}
      defaultCurrency="USD"
      submitAction={async () => ({ ok: true })}
      tabOrder={['types', 'form', 'raw']}
      initialDraft={{
        date: '2026-12-30',
        payee: 'Test',
        status: 'none',
        postings,
      }}
    />
  );

const saveButton = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: 'Add transaction' });

describe('TransactionEntry, fixing a balance on Types', () => {
  const differencePicker = () =>
    screen.getByRole('combobox', { name: 'Difference goes to' });
  const sendDifferenceTo = async (account: string) => {
    const [row] = await typeIntoCombobox(differencePicker(), account);
    await act(async () => row.click());
  };
  const renderFix = () =>
    renderOnTypes([
      {
        account: 'Assets:Checking',
        amount: '',
        currency: '',
        assertion: { amount: '95', currency: 'USD' },
      },
      { account: 'Equity:Adjustments', amount: '', currency: '' },
    ]);

  it('submits the picked difference account as the blank posting', async () => {
    await renderFix();
    expect(differencePicker().textContent).toBe('Equity:Adjustments');
    await sendDifferenceTo('Expenses:Fees:MovingMoney');
    const submitted = document.querySelector<HTMLInputElement>(
      'input[name="draft"]'
    )!.value;
    expect(JSON.parse(submitted).postings[1]).toEqual({
      account: 'Expenses:Fees:MovingMoney',
      amount: '',
      currency: '',
    });
    expect(saveButton().disabled).toBe(false);
  });

  it('refuses to send the difference to the account being fixed', async () => {
    await renderFix();
    expect(saveButton().disabled).toBe(false);
    await sendDifferenceTo('Assets:Checking');
    expect(saveButton().disabled).toBe(true);
  });
});

describe('TransactionEntry, blanking a checked amount on Types', () => {
  // The blanked entry has the same postings as a Fix balance entry.
  it('still refuses the save when the entry is an income', async () => {
    await renderOnTypes([
      {
        account: 'Assets:Checking',
        amount: '1000',
        currency: 'USD',
        assertion: { amount: '5000', currency: 'USD' },
      },
      { account: 'Income:Salary', amount: '-1000', currency: 'USD' },
    ]);
    await typeIntoInput(
      document.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!,
      ''
    );
    expect(document.body.textContent).toContain(
      'This line has a balance check (= USD 5000); give it an amount'
    );
    expect(saveButton().disabled).toBe(true);
  });
});
