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
  // The same EUR 0.00 leftover, beside a debt still open in KIRT.
  '2026/12/16 Lent to Quinn',
  '    Assets:Receivable:Quinn               (EUR 10.00 / 3)',
  '    Assets:Checking',
  '',
  '2026/12/17 Quinn paid me back',
  '    Assets:Checking                       EUR 3.33',
  '    Assets:Receivable:Quinn',
  '',
  '2026/12/18 Quinn covered the groceries',
  '    Expenses:Groceries                    KIRT 3,000',
  '    Liabilities:Payable:Quinn',
  '',
].join('\n');

const DECIMAL_COMMA_JOURNAL = `--decimal-comma

2026/12/12 Fred covered a bill
    Expenses:Bills                        12,50 EUR
    Liabilities:Payable:Fred
`;

const { replies, ledgerStub } = vi.hoisted(() => ({
  replies: [] as Promise<string>[],
  ledgerStub: {
    // A test that types before ledger answers holds the answer back with this.
    opened: Promise.resolve(),
    journal: '',
  },
}));

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'user-1' }),
}));
vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) => {
    const reply = ledgerStub.opened.then(() =>
      withLedgerJournal(ledgerStub.journal, (ledger) =>
        ledger(['--sort', '-date', ...args])
      )
    );
    replies.push(reply);
    return reply;
  },
}));
vi.mock('@/features/currencies/actions', () => ({
  upsertMappingAction: vi.fn(),
  loadCommodityContextAction: vi.fn(async () => ({})),
  searchCommoditiesAction: vi.fn(async () => [
    {
      symbol: 'EUR',
      kind: 'fiat',
      providerId: null,
      label: 'Euro',
      detail: null,
    },
  ]),
}));

const settleSpec = QUICK_ENTRY_SPECS.find((spec) => spec.kind === 'settle')!;

const amount = () =>
  screen.getByLabelText<HTMLInputElement>('Amount of the debt');

// The amount's accessible description, null when it has none.
const hint = () => {
  const id = amount().getAttribute('aria-describedby');
  return id && document.getElementById(id)?.textContent;
};

// The debt's currency; the second picker is for the money that moved.
const currency = () => screen.getAllByRole('combobox', { name: 'Currency' })[0];

const pickEuro = async () => {
  await typeIntoCombobox(currency(), 'EUR');
  const option = await screen.findByText('Euro');
  await act(async () => option.click());
};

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
    ledgerStub.opened = Promise.resolve();
    ledgerStub.journal = JOURNAL;
    await renderInDom(
      <Dialog open>
        <QuickTypeForm
          spec={settleSpec}
          accounts={[
            'Assets:Checking',
            'Assets:Receivable:Alex',
            'Assets:Receivable:Penny',
            'Liabilities:Payable:Fred',
            'Liabilities:Payable:Quinn',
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

  it('fills the one real balance beside a leftover too small to show', async () => {
    await pick('Quinn');
    await answered();
    expect(amount().value).toBe('3,000');
    expect(currency().textContent).toBe('KIRT');
    expect(pressed()).toEqual(['You paid them back']);
  });

  it('keeps a typed amount with its currency and direction, and shows the open balance beside it', async () => {
    await typeIntoInput(amount(), '50');
    await pick('Shayan_Vahdati');
    await answered();
    expect(amount().value).toBe('50');
    expect(currency().textContent).toBe('USD');
    expect(pressed()).toEqual(['They paid you back']);
    expect(hint()).toBe('You owe Shayan_Vahdati KIRT 3,000');
    expect(screen.getByRole('status').textContent).toBe(hint());
  });

  it('keeps an amount typed before ledger answers, with its currency and direction', async () => {
    let open = () => {};
    ledgerStub.opened = new Promise((resolve) => (open = resolve));
    await pick('Shayan_Vahdati');
    await typeIntoInput(amount(), '50');
    expect(hint()).toBeNull();
    open();
    await answered();
    expect(hint()).toBe('You owe Shayan_Vahdati KIRT 3,000');
    expect(amount().value).toBe('50');
    expect(currency().textContent).toBe('USD');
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

  it('asks ledger nothing for a name with no debt account', async () => {
    await pick('Stranger');
    expect(replies).toHaveLength(0);
  });

  it('drops a reply for a name since changed', async () => {
    let open = () => {};
    ledgerStub.opened = new Promise((resolve) => (open = resolve));
    await pick('Shayan_Vahdati');
    await pick('Stranger');
    open();
    await answered();
    expect(amount().value).toBe('');
    expect(currency().textContent).toBe('USD');
    expect(pressed()).toEqual(['They paid you back']);
    expect(hint()).toBeNull();
  });

  it('overrides a direction and currency set by hand when no amount was typed', async () => {
    await act(async () => screen.getByText('You paid them back').click());
    await pickEuro();
    expect(currency().textContent).toBe('EUR');
    await pick('Alex');
    await answered();
    expect(amount().value).toBe('1,250.5');
    expect(currency().textContent).toBe('AUD');
    expect(pressed()).toEqual(['They paid you back']);
  });

  it('keeps a direction and currency set by hand when the person has no open balance', async () => {
    await act(async () => screen.getByText('You paid them back').click());
    await pickEuro();
    await pick('Stranger');
    expect(currency().textContent).toBe('EUR');
    expect(pressed()).toEqual(['You paid them back']);
  });

  it('keeps an amount typed over a suggestion in the currency and direction it was typed in', async () => {
    await pick('Shayan_Vahdati');
    await answered();
    await typeIntoInput(amount(), '40');
    const expectKept = () => {
      expect(amount().value).toBe('40');
      expect(currency().textContent).toBe('KIRT');
      expect(pressed()).toEqual(['You paid them back']);
    };

    replies.length = 0;
    await pick('Alex');
    await answered();
    expectKept();
    expect(hint()).toBe('Alex owes you AUD 1250.50');

    await pick('Stranger');
    expectKept();
    expect(hint()).toBeNull();
  });

  it.each([
    [
      'held in several currencies',
      'Fred',
      'Fred owes you KIRT 700, You owe Fred USD 20.00',
    ],
    ['too small to show', 'Penny', null],
  ])(
    'leaves the amount empty for a balance %s',
    async (_case, person, shown) => {
      await pick(person);
      await answered();
      expect(amount().value).toBe('');
      expect(pressed()).toEqual(['They paid you back']);
      expect(hint()).toBe(shown);
    }
  );

  // The field refuses decimals in such a journal, so the amount is left to type.
  it('fills all but the amount for a balance with decimals in a --decimal-comma journal', async () => {
    ledgerStub.journal = DECIMAL_COMMA_JOURNAL;
    await pick('Fred');
    await answered();
    expect(hint()).toBe('You owe Fred 12,50 EUR');
    expect(amount().value).toBe('');
    expect(currency().textContent).toBe('EUR');
    expect(pressed()).toEqual(['You paid them back']);
  });
});
