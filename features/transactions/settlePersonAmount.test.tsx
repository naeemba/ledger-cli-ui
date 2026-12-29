// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QuickTypeForm } from './QuickTypeForm';
import { QUICK_ENTRY_SPECS } from './quickEntrySpecs';
import { Dialog } from '@/components/ui/dialog';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import {
  typeIntoCombobox,
  typeIntoInput,
} from '@/lib/test-utils/typeIntoCombobox';
import { screen, waitFor } from '@testing-library/dom';

const JOURNAL = [
  'commodity EUR',
  '    format EUR 1,000.00',
  '',
  '2026/12/01 Shayan covered the groceries',
  '    Expenses:Groceries                    KIRT 5,000',
  '    Liabilities:Payable:Shayan_Vahdati',
  '',
  '2026/12/10 Paid Shayan part of it back',
  '    Liabilities:Payable:Shayan_Vahdati    KIRT 2,000',
  '    Assets:Checking',
  '',
  '2026/12/11 Lent to Alex',
  '    Assets:Receivable:Alex                AUD 1250.50',
  '    Assets:Checking',
  '',
  '2026/12/12 Fred covered a bill',
  '    Expenses:Bills                        USD 20.00',
  '    Liabilities:Payable:Fred',
  '',
  '2026/12/13 Lent to Fred',
  '    Assets:Receivable:Fred                KIRT 700',
  '    Assets:Checking',
  '',
  // Leaves EUR 0.00333, which ledger shows as EUR 0.00.
  '2026/12/14 Lent to Penny',
  '    Assets:Receivable:Penny               (EUR 10.00 / 3)',
  '    Assets:Checking',
  '',
  '2026/12/15 Penny paid me back',
  '    Assets:Checking                       EUR 3.33',
  '    Assets:Receivable:Penny',
  '',
].join('\n');

const { replies } = vi.hoisted(() => ({
  replies: [] as Promise<string>[],
}));

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'user-1' }),
}));
vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) => {
    const reply = withLedgerJournal(JOURNAL, (ledger) =>
      ledger(['--sort', '-date', ...args])
    );
    replies.push(reply);
    return reply;
  },
}));

const settleSpec = QUICK_ENTRY_SPECS.find((spec) => spec.kind === 'settle')!;

const amount = () =>
  screen.getByLabelText<HTMLInputElement>('Amount of the debt');

const pressed = () =>
  screen
    .getAllByRole('button', { pressed: true })
    .map((button) => button.textContent);

const pick = async (person: string) => {
  const [option] = await typeIntoCombobox(
    screen.getByRole('combobox', { name: 'Name' }),
    person
  );
  await act(async () => option.click());
};

// Lets the form take in ledger's answer, for a test that nothing changes.
const answered = async () => {
  await waitFor(() => expect(replies).not.toHaveLength(0));
  await act(async () => {
    await Promise.all(replies);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe('settle up suggests the open balance (ledger 3.4.1)', () => {
  beforeEach(async () => {
    replies.length = 0;
    await renderInDom(
      <Dialog open>
        <QuickTypeForm
          spec={settleSpec}
          accounts={[
            'Assets:Checking',
            'Assets:Receivable:Alex',
            'Assets:Receivable:Penny',
            'Liabilities:Payable:Fred',
            'Liabilities:Payable:Shayan_Vahdati',
          ]}
          defaultCurrency="USD"
          onSave={vi.fn()}
          onDone={vi.fn()}
        />
      </Dialog>
    );
  });

  it('fills what you owe, as paid by you, and lets the user change it', async () => {
    await pick('Shayan_Vahdati');
    await answered();
    expect(amount().value).toBe('3,000');
    expect(screen.getByText('KIRT')).toBeTruthy();
    // The form opens on "They paid you back", which would double this debt.
    expect(pressed()).toEqual(['You paid them back']);

    await typeIntoInput(amount(), '1000');
    expect(amount().value).toBe('1,000');
  });

  it('fills what they owe, as paid by them', async () => {
    await pick('Alex');
    await answered();
    expect(amount().value).toBe('1,250.5');
    expect(pressed()).toEqual(['They paid you back']);
  });

  it('keeps an amount the user typed, and the direction with it', async () => {
    await typeIntoInput(amount(), '50');
    await pick('Shayan_Vahdati');
    await answered();
    expect(screen.getByText('KIRT')).toBeTruthy();
    expect(amount().value).toBe('50');
    expect(pressed()).toEqual(['They paid you back']);
  });

  it.each(['Stranger', 'Fred'])(
    'undoes the whole suggestion when the next person, %s, has none',
    async (next) => {
      await pick('Shayan_Vahdati');
      await answered();
      expect(pressed()).toEqual(['You paid them back']);
      await pick(next);
      await answered();
      expect(amount().value).toBe('');
      expect(pressed()).toEqual(['They paid you back']);
      expect(screen.queryByText('KIRT')).toBeNull();
      expect(screen.getByText('USD')).toBeTruthy();
    }
  );

  it('keeps only what the user set by hand when the person changes', async () => {
    await act(async () => screen.getByText('You paid them back').click());
    await pick('Alex');
    await answered();
    expect(pressed()).toEqual(['They paid you back']);
    await typeIntoInput(amount(), '40');
    await pick('Stranger');
    expect(amount().value).toBe('40');
    expect(pressed()).toEqual(['You paid them back']);
    expect(screen.queryByText('AUD')).toBeNull();
    expect(screen.getByText('USD')).toBeTruthy();
  });

  it.each([
    ['held in several currencies', 'Fred'],
    ['too small to show', 'Penny'],
  ])('leaves the amount empty for a balance %s', async (_case, person) => {
    await pick(person);
    await answered();
    expect(amount().value).toBe('');
    expect(pressed()).toEqual(['They paid you back']);
  });
});
