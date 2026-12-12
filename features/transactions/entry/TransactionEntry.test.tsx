import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import type { TransactionActionState } from '../actions';
import TransactionEntry from './TransactionEntry';
import type { TabId } from '@/lib/transactions/entryTabs';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

// A settled save result for the render to see; undefined keeps the real hook.
const settled = vi.hoisted(() => ({
  state: undefined as TransactionActionState | undefined,
}));
vi.mock('react', async (importOriginal) => {
  const react = await importOriginal<typeof import('react')>();
  return {
    ...react,
    useActionState: ((action: never, initial: never) =>
      settled.state
        ? [settled.state, () => {}, false]
        : react.useActionState(action, initial)) as typeof react.useActionState,
  };
});

const html = (node: React.ReactNode) => renderToStaticMarkup(node);
const noopAction = async () => ({ ok: true }) as never;

describe('TransactionEntry', () => {
  const common = {
    accounts: ['Assets:Checking'],
    payees: ['Whole Foods'],
    defaultCurrency: 'USD',
    submitAction: noopAction,
  };

  it('renders the Form tab', () => {
    const out = html(<TransactionEntry {...common} />);
    expect(out).toContain('Form');
    // TabBar renders a tab button
    expect(out).toContain('role="tab"');
  });

  it('registers a Raw tab', () => {
    const out = html(
      <TransactionEntry
        {...common}
        initialDraft={{
          date: '2026-06-29',
          payee: 'Acme',
          status: 'none',
          postings: [
            { account: 'Income:Salary', amount: '-100', currency: 'USD' },
            { account: 'Assets:Checking', amount: '100', currency: 'USD' },
          ],
        }}
      />
    );
    expect(out).toContain('Raw');
  });

  it('renders posting accounts from initialDraft', () => {
    const out = html(
      <TransactionEntry
        {...common}
        initialDraft={{
          payee: 'Whole Foods',
          status: 'none',
          postings: [
            { account: 'Expenses:Groceries', amount: '42.50', currency: 'USD' },
            { account: 'Assets:Checking', amount: '', currency: 'USD' },
          ],
        }}
      />
    );
    expect(out).toContain('Expenses:Groceries');
    expect(out).toContain('Assets:Checking');
  });

  it('hidden draft input contains serialized JSON', () => {
    const out = html(
      <TransactionEntry
        {...common}
        initialDraft={{
          payee: 'Whole Foods',
          status: 'none',
          postings: [
            { account: 'Expenses:Groceries', amount: '42.50', currency: 'USD' },
            { account: 'Assets:Checking', amount: '', currency: 'USD' },
          ],
        }}
      />
    );
    // The hidden input with name="draft" must exist and contain JSON
    expect(out).toContain('name="draft"');
    // JSON is HTML-attribute-escaped; check the escaped form of "payee":"Whole Foods"
    expect(out).toContain('&quot;payee&quot;:&quot;Whole Foods&quot;');
  });

  it('renders Add transaction button for create mode', () => {
    const out = html(<TransactionEntry {...common} />);
    expect(out).toContain('Add transaction');
  });

  it('renders Save changes button for edit mode', () => {
    const out = html(
      <TransactionEntry
        {...common}
        mode="edit"
        uid="abc123"
        initialDraft={{
          payee: 'Test',
          status: 'none',
          postings: [
            { account: 'Expenses:Food', amount: '10', currency: 'USD' },
            { account: 'Assets:Cash', amount: '-10', currency: 'USD' },
          ],
        }}
      />
    );
    expect(out).toContain('Save changes');
  });

  it('shows Types as the first tab and defaults to it in create mode', () => {
    const out = html(
      <TransactionEntry
        accounts={[]}
        payees={[]}
        defaultCurrency="USD"
        submitAction={async () => ({ ok: false })}
      />
    );
    expect(out).toContain('Types');
    // Types is the default lens in create mode. An empty draft preselects the
    // Expense type, so the type picker renders (the "Fix balance" option is
    // unique to it) instead of the "Pick a type" prompt.
    expect(out).toContain('Fix balance');
    expect(out).not.toContain('Pick a type');
  });

  it('defaults to the Form tab in edit mode when the draft matches no type', () => {
    const out = html(
      <TransactionEntry
        {...common}
        mode="edit"
        uid="abc123"
        initialDraft={{
          payee: 'Split',
          status: 'none',
          note: '',
          postings: [
            {
              account: 'Equity:Opening Balances',
              amount: '10',
              currency: 'USD',
            },
            { account: 'Assets:Checking', amount: '-10', currency: 'USD' },
          ],
        }}
      />
    );
    // Form tab is active → its Postings UI renders, NOT the Types "Pick a type" prompt.
    expect(out).not.toContain('Pick a type');
    expect(out).toContain('+ Add posting');
  });

  it('renders tabs in a custom order with the first tab active', () => {
    const out = html(
      <TransactionEntry {...common} tabOrder={['raw', 'form', 'types']} />
    );
    // The first ordered tab (Raw) is the selected one.
    const rawIdx = out.indexOf('Raw');
    const formIdx = out.indexOf('Form');
    const typesIdx = out.indexOf('Types');
    expect(rawIdx).toBeGreaterThan(-1);
    expect(rawIdx).toBeLessThan(formIdx);
    expect(formIdx).toBeLessThan(typesIdx);
    // Raw is the active tab → its LedgerEditor surface renders.
    expect(out).toContain('aria-label="Transaction ledger text"');
  });

  it('defaults to the first tab order entry when tabOrder is omitted', () => {
    const out = html(<TransactionEntry {...common} />);
    const typesIdx = out.indexOf('Types');
    const formIdx = out.indexOf('Form');
    const rawIdx = out.indexOf('Raw');
    expect(typesIdx).toBeLessThan(formIdx);
    expect(formIdx).toBeLessThan(rawIdx);
  });

  it('keeps Save on for a prefilled entry with balance assignments on Types', () => {
    const out = html(
      <TransactionEntry
        {...common}
        tabOrder={['types', 'form', 'raw']}
        initialDraft={{
          date: '2026-12-06',
          payee: 'move BTC to Tangem Third',
          status: 'none',
          postings: [
            {
              account: 'Assets:Crypto:Tangem:First',
              amount: '',
              currency: '',
              assertion: { amount: '0', currency: 'BTC' },
            },
            {
              account: 'Assets:Crypto:Tangem:Third',
              amount: '',
              currency: '',
              assertion: { amount: '1.02943231', currency: 'BTC' },
            },
            { account: 'Expenses:Fees', amount: '', currency: '' },
          ],
        }}
      />
    );
    expect(out).not.toContain('balance check');
    expect(out).toContain('>Add transaction<');
    expect(out).not.toMatch(/<button[^>]*disabled=""[^>]*>Add transaction/);
  });

  describe('a refused save', () => {
    const rawEntry = {
      payee: 'TEST',
      status: 'none' as const,
      postings: [
        { account: 'Expenses:Account', amount: '10', currency: '' },
        { account: 'Assets:Cash', amount: '', currency: '' },
      ],
    };
    const refuse = (
      state: TransactionActionState,
      tabOrder: TabId[] = ['raw', 'form', 'types']
    ) => {
      settled.state = state;
      try {
        return html(
          <TransactionEntry
            {...common}
            tabOrder={tabOrder}
            initialDraft={rawEntry}
          />
        );
      } finally {
        settled.state = undefined;
      }
    };

    it('shows a field-only refusal on the Raw tab', () => {
      const out = refuse({
        ok: false,
        fieldErrors: { 'postings.0.currency': 'Currency is required' },
      });
      expect(out).toContain('Currency is required');
    });

    it('shows a form error on the Raw tab', () => {
      expect(refuse({ ok: false, formError: 'Journal is locked' })).toContain(
        'Journal is locked'
      );
    });

    it('leaves a field the Form tab shows inline out of the alert', () => {
      const out = refuse(
        {
          ok: false,
          fieldErrors: { payee: 'Payee contains forbidden characters' },
        },
        ['form', 'raw', 'types']
      );
      expect(out.split('Payee contains forbidden characters')).toHaveLength(2);
      expect(out).not.toContain('role="alert"');
    });

    it('alerts on the Form tab for a field it does not show inline', () => {
      const out = refuse(
        {
          ok: false,
          fieldErrors: {
            'payee': 'Payee contains forbidden characters',
            'postings.0.currency': 'Currency is required',
          },
        },
        ['form', 'raw', 'types']
      );
      expect(out).toContain('Currency is required');
      expect(out.split('Payee contains forbidden characters')).toHaveLength(2);
    });

    it('shows nothing before the first save', () => {
      const out = html(
        <TransactionEntry
          {...common}
          tabOrder={['raw', 'form', 'types']}
          initialDraft={rawEntry}
        />
      );
      expect(out).not.toContain('Could not save');
      expect(out).not.toContain('role="alert"');
    });
  });
});
