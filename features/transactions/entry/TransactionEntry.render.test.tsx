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
import { EditorView } from '@codemirror/view';
import { screen } from '@testing-library/dom';

// One router for every render, as in the app: a new one would re-run the save
// effect while the save is pending.
vi.mock('next/navigation', () => {
  const router = { push: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router };
});
vi.mock('./actions/getFixBalancePreview', () => ({
  getFixBalancePreview: vi.fn().mockResolvedValue(null),
}));

const renderOnTypes = (
  postings: PostingDraft[],
  mode: 'create' | 'edit' = 'create'
) =>
  renderInDom(
    <TransactionEntry
      accounts={['Assets:Checking', 'Expenses:Fees:MovingMoney']}
      payees={['Corner Shop']}
      defaultCurrency="USD"
      mode={mode}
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

const openTab = (name: string) =>
  act(async () => screen.getByRole('tab', { name }).click());

const pickType = (name: RegExp) =>
  act(async () => screen.getByRole('button', { name }).click());

const editInRaw = async (edit: (text: string) => string) => {
  await openTab('Raw');
  const editor = EditorView.findFromDOM(
    document.querySelector<HTMLElement>('.cm-editor')!
  )!;
  const text = editor.state.doc.toString();
  await act(async () =>
    editor.dispatch({
      changes: { from: 0, to: text.length, insert: edit(text) },
    })
  );
};

/** The draft a save would send. */
const submittedDraft = () =>
  JSON.parse(
    document.querySelector<HTMLInputElement>('input[name="draft"]')!.value
  );

/** Picks another payee and answers with the draft a save would send. */
const editPayee = async () => {
  const [row] = await typeIntoCombobox(
    screen.getByRole('combobox', { name: 'Payee' }),
    'Corner Shop'
  );
  await act(async () => row.click());
  const submitted = submittedDraft();
  expect(submitted.payee).toBe('Corner Shop');
  return submitted;
};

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

  it('reopens Fix balance after another type was only looked at', async () => {
    await renderOnTypes([
      {
        account: 'Expenses:Fees:MovingMoney',
        amount: '10',
        currency: 'USD',
      },
      { account: 'Assets:Checking', amount: '-10', currency: 'USD' },
    ]);
    await pickType(/Fix balance/);
    const [row] = await typeIntoCombobox(
      screen.getByRole('combobox', { name: 'Account' }),
      'Assets:Checking'
    );
    await act(async () => row.click());
    await typeIntoInput(
      document.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!,
      '95'
    );
    expect(saveButton().disabled).toBe(false);

    await pickType(/Expense/);
    expect(saveButton().disabled).toBe(false);
    await openTab('Form');
    await openTab('Types');
    expect(differencePicker().textContent).toBe('Equity:Adjustments');
    expect(saveButton().disabled).toBe(false);
  });

  it('saves a fix typed in Raw with its blank line first', async () => {
    // Starts without the fix: an assignment the entry began with always saves.
    await renderOnTypes([
      { account: 'Expenses:Fees:MovingMoney', amount: '10', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-10', currency: 'USD' },
    ]);
    await editInRaw((text) =>
      [
        text.split('\n')[0],
        '    Equity:Adjustments',
        '    Assets:Checking  = USD 95',
      ].join('\n')
    );
    expect(saveButton().disabled).toBe(false);
    await openTab('Types');
    expect(saveButton().disabled).toBe(false);
  });
});

describe('TransactionEntry, blanking a checked amount on Types', () => {
  // The blanked entry has the same postings as a Fix balance entry.
  const blankCheckedIncome = async () => {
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
  };

  it('still refuses the save when the entry is an income', async () => {
    await blankCheckedIncome();
    expect(document.body.textContent).toContain(
      'This line has a balance check (= USD 5000); give it an amount'
    );
    expect(saveButton().disabled).toBe(true);
  });

  it('still refuses the save after leaving Types and coming back', async () => {
    await blankCheckedIncome();
    await openTab('Form');
    await openTab('Types');
    expect(saveButton().disabled).toBe(true);
    // The second visit opens no form, and the third must not forget why.
    await openTab('Raw');
    await openTab('Types');
    expect(saveButton().disabled).toBe(true);
  });

  it('opens Fix balance for one written in Form after leaving Types', async () => {
    await blankCheckedIncome();
    await openTab('Form');
    const [row] = await typeIntoCombobox(
      screen.getAllByRole('combobox', { name: /account/i })[1],
      'Expenses:Fees:MovingMoney'
    );
    await act(async () => row.click());
    await openTab('Types');
    expect(
      screen.getByRole('combobox', { name: 'Difference goes to' }).textContent
    ).toBe('Expenses:Fees:MovingMoney');
    expect(saveButton().disabled).toBe(false);
  });

  // A check the entry started with blocks changing the type, so this one is
  // typed in Raw.
  const blankIncomeCheckedInRaw = async () => {
    await renderOnTypes([
      { account: 'Assets:Checking', amount: '1000', currency: 'USD' },
      { account: 'Income:Salary', amount: '-1000', currency: 'USD' },
    ]);
    await editInRaw((text) =>
      text.replace(/Assets:Checking.*/, 'Assets:Checking  USD 1000 = USD 5000')
    );
    await openTab('Types');
    await typeIntoInput(
      document.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!,
      ''
    );
    expect(saveButton().disabled).toBe(true);
  };

  it('reopens Fix balance once it was picked for the blanked entry', async () => {
    await blankIncomeCheckedInRaw();
    await pickType(/Fix balance/);
    await openTab('Form');
    await openTab('Types');
    expect(
      screen.getByRole('combobox', { name: 'Difference goes to' }).textContent
    ).toBe('Income:Salary');
    expect(saveButton().disabled).toBe(false);
  });

  it('still refuses the save after another type was only looked at', async () => {
    await blankIncomeCheckedInRaw();
    await pickType(/Expense/);
    await openTab('Form');
    await openTab('Types');
    expect(
      screen.queryByRole('combobox', { name: 'Difference goes to' })
    ).toBeNull();
    expect(saveButton().disabled).toBe(true);
  });

  it('still refuses the save when Fix balance is picked for an expense', async () => {
    await renderOnTypes([
      { account: 'Expenses:Fees:MovingMoney', amount: '10', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-10', currency: 'USD' },
    ]);
    await editInRaw((text) =>
      text.replace(/Assets:Checking.*/, 'Assets:Checking  USD -10 = USD 95')
    );
    await openTab('Types');
    await typeIntoInput(
      document.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!,
      ''
    );
    expect(saveButton().disabled).toBe(true);
    await pickType(/Fix balance/);
    expect(saveButton().disabled).toBe(true);
    await openTab('Form');
    await openTab('Types');
    expect(saveButton().disabled).toBe(true);
  });
});

describe('TransactionEntry, the same account on both sides on Types', () => {
  const savings = { account: 'Assets:Savings', amount: '10', currency: 'USD' };
  const fee = {
    account: 'Expenses:Fees:MovingMoney',
    amount: '1',
    currency: 'USD',
  };

  it.each([
    {
      type: 'transfer',
      picker: 'To',
      lines: [savings],
      paid: '-10',
      message: 'Source and destination must differ.',
    },
    {
      type: 'transfer with a fee',
      picker: 'To',
      lines: [savings, fee],
      paid: '-11',
      message: 'Source and destination must differ.',
    },
    {
      type: 'exchange in one currency',
      picker: 'Into',
      lines: [
        {
          ...savings,
          amount: '9',
          cost: { amount: '10', currency: 'USD' },
        },
      ],
      paid: '-10',
      message: 'Pick a different account or a different currency to receive.',
    },
  ])('refuses to save the $type', async ({ picker, lines, paid, message }) => {
    await renderOnTypes([
      ...lines,
      { account: 'Assets:Checking', amount: paid, currency: 'USD' },
    ]);
    expect(saveButton().disabled).toBe(false);
    const intoPicker = () => screen.getByRole('combobox', { name: picker });
    const [row] = await typeIntoCombobox(intoPicker(), 'Assets:Checking');
    await act(async () => row.click());
    expect(intoPicker().textContent).toBe('Assets:Checking');
    expect(saveButton().disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe(message);
  });

  it('saves an exchange between two currencies of one account', async () => {
    await renderOnTypes([
      {
        account: 'Assets:Broker',
        amount: '1',
        currency: 'AAPL',
        cost: { amount: '200', currency: 'USD' },
      },
      { account: 'Assets:Broker', amount: '-200', currency: 'USD' },
    ]);
    expect(screen.getByRole('combobox', { name: 'Into' }).textContent).toBe(
      'Assets:Broker'
    );
    expect(saveButton().disabled).toBe(false);
  });

  it('keeps the balance check and comment on the paying line when only the payee is edited', async () => {
    const stock = {
      account: 'Assets:Broker',
      amount: '1',
      currency: 'AAPL',
      cost: { amount: '200', currency: 'USD' },
    };
    const paid = {
      account: 'Assets:Broker',
      amount: '-200',
      currency: 'USD',
      assertion: { amount: '800', currency: 'USD' },
      comment: 'settled in cash',
    };
    await renderOnTypes([paid, stock], 'edit');
    expect((await editPayee()).postings).toEqual([paid, stock]);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' })
        .disabled
    ).toBe(false);
  });

  it('leaves a transfer with two source lines to Form and Raw', async () => {
    const paidPart = {
      account: 'Assets:Checking',
      amount: '-5',
      currency: 'USD',
    };
    await renderOnTypes([paidPart, savings, paidPart]);
    expect(screen.queryByRole('combobox', { name: 'To' })).toBeNull();
    expect(screen.getByText(/doesn't map to a quick type/)).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
  });

  it('keeps a second line on the destination when only the payee is edited', async () => {
    const lines = [
      { account: 'Assets:Savings', amount: '100', currency: 'USD' },
      { account: 'Assets:Savings', amount: '-10', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-90', currency: 'USD' },
    ];
    await renderOnTypes(lines, 'edit');
    expect((await editPayee()).postings).toEqual(lines);
  });
});

describe('TransactionEntry, a transfer with an extra item on its destination', () => {
  const addItemOnDestination = async () => {
    await renderOnTypes([
      { account: 'Assets:Savings', amount: '100', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-100', currency: 'USD' },
    ]);
    await act(async () =>
      screen.getByRole('button', { name: '+ Add item' }).click()
    );
    const itemAccount = () => screen.getByRole('combobox', { name: 'Account' });
    const [row] = await typeIntoCombobox(itemAccount(), 'Assets:Savings');
    await act(async () => row.click());
    expect(itemAccount().textContent).toBe('Assets:Savings');
    await typeIntoInput(
      document.querySelector<HTMLInputElement>('input[aria-label="Amount"]')!,
      '-10'
    );
    expect(submittedDraft().postings).toEqual([
      { account: 'Assets:Savings', amount: '100', currency: 'USD' },
      { account: 'Assets:Savings', amount: '-10', currency: 'USD' },
      { account: 'Assets:Checking', amount: '', currency: '' },
    ]);
  };

  it('starts the form empty instead of dropping a line', async () => {
    await addItemOnDestination();
    await pickType(/Expense/);
    await pickType(/Transfer/);
    expect(
      screen.getByRole('combobox', { name: 'To' }).textContent
    ).not.toContain('Assets:Savings');
    const { postings } = await editPayee();
    const empty = { account: '', amount: '', currency: 'USD' };
    expect(postings).toEqual([empty, empty]);
    expect(saveButton().disabled).toBe(true);
  });

  it('stays on Transfer after "Save & add another"', async () => {
    await addItemOnDestination();
    await act(async () =>
      screen.getByRole('button', { name: 'Save & add another' }).click()
    );
    expect(submittedDraft().payee).toBe('');
    expect(screen.queryByRole('combobox', { name: 'To' })).not.toBeNull();
  });
});

describe('TransactionEntry, an expense after a look at Fix balance', () => {
  it('stays on Expense after "Save & add another"', async () => {
    await renderOnTypes([
      { account: 'Expenses:Fees:MovingMoney', amount: '10', currency: 'USD' },
      { account: 'Assets:Checking', amount: '-10', currency: 'USD' },
    ]);
    await pickType(/Fix balance/);
    await pickType(/Expense/);
    await act(async () =>
      screen.getByRole('button', { name: 'Save & add another' }).click()
    );
    expect(submittedDraft().payee).toBe('');
    expect(
      screen.queryByRole('combobox', { name: 'Difference goes to' })
    ).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Spent on' })).not.toBeNull();
  });
});
