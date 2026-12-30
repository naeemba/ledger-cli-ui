// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { FormLens, addedPostingCurrency } from './FormLens';
import { initDraft } from './draftReducer';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { typeIntoCombobox } from '@/lib/test-utils/typeIntoCombobox';
import { screen } from '@testing-library/dom';

const html = (node: React.ReactNode) => renderToStaticMarkup(node);

describe('FormLens', () => {
  const draft = initDraft(
    {
      date: '2026-06-29',
      payee: 'Whole Foods',
      postings: [
        { account: 'Expenses:Groceries', amount: '42.50', currency: 'USD' },
        { account: 'Assets:Checking', amount: '-42.50', currency: 'USD' },
      ],
    },
    'USD'
  );

  it('renders the payee value and posting accounts', () => {
    const out = html(
      <FormLens
        draft={draft}
        dispatch={() => {}}
        accounts={['Assets:Checking']}
        payees={['Whole Foods']}
        defaultCurrency="USD"
      />
    );
    expect(out).toContain('Whole Foods');
    expect(out).toContain('Expenses:Groceries');
    expect(out).toContain('Assets:Checking');
  });

  it('renders the date value', () => {
    const out = html(
      <FormLens
        draft={draft}
        dispatch={() => {}}
        accounts={[]}
        payees={[]}
        defaultCurrency="USD"
      />
    );
    expect(out).toContain('2026-06-29');
  });

  it('labels a posting account typed as the end of an existing one a new account', async () => {
    await renderInDom(
      <FormLens
        draft={draft}
        dispatch={() => {}}
        accounts={['Assets:Bank:Blubank']}
        payees={[]}
        defaultCurrency="USD"
      />
    );
    const [picker] = screen.getAllByRole('combobox', { name: 'Account' });
    const rows = await typeIntoCombobox(picker, 'Blubank');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Assets:Bank:Blubank',
      'Blubank (new account)',
    ]);
  });
});

describe('addedPostingCurrency', () => {
  it("follows the transaction's own commodity over the entry currency", () => {
    expect(
      addedPostingCurrency(
        [
          { account: 'Expenses:Groceries', amount: '40', currency: 'EUR' },
          { account: 'Assets:Bank', amount: '', currency: 'USD' },
        ],
        'KIRT'
      )
    ).toBe('EUR');
  });

  it('follows a currency picked before any amount is typed', () => {
    expect(
      addedPostingCurrency(
        [
          { account: '', amount: '', currency: 'EUR' },
          { account: '', amount: '', currency: 'KIRT' },
        ],
        'KIRT'
      )
    ).toBe('EUR');
  });

  it('follows an exchange\'s cost commodity, as its "+ item" does', () => {
    expect(
      addedPostingCurrency(
        [
          {
            account: 'Assets:Cash',
            amount: '100',
            currency: 'EUR',
            cost: { amount: '110', currency: 'USD' },
          },
          { account: 'Assets:Bank', amount: '-110', currency: 'USD' },
        ],
        'KIRT'
      )
    ).toBe('USD');
  });

  it('falls back to the entry currency when the draft has none', () => {
    expect(
      addedPostingCurrency([{ account: '', amount: '', currency: '' }], 'KIRT')
    ).toBe('KIRT');
  });
});

describe('FormLens, read by a screen reader', () => {
  it('names the payee, the status and every posting row account and amount', async () => {
    await renderInDom(
      <FormLens
        draft={initDraft(
          {
            date: '2026-06-29',
            payee: '',
            postings: [
              { account: '', amount: '', currency: 'USD' },
              { account: '', amount: '', currency: 'USD' },
            ],
          },
          'USD'
        )}
        dispatch={() => {}}
        accounts={['Assets:Checking']}
        payees={['Whole Foods']}
        defaultCurrency="USD"
      />
    );
    expect(screen.getByRole('combobox', { name: 'Payee' })).toBeTruthy();
    expect(screen.getAllByRole('combobox', { name: 'Account' })).toHaveLength(
      2
    );
    expect(screen.getAllByRole('textbox', { name: 'Amount' })).toHaveLength(2);
    expect(screen.getByRole('group', { name: 'Status' })).toBeTruthy();
  });
});
