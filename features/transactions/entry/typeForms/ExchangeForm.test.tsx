import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { initDraft } from '../draftReducer';
import { ExchangeForm } from './ExchangeForm';

// The options each rendered Combobox was given, by its id: the list only
// shows once the popup is open.
const { optionsById } = vi.hoisted(() => ({
  optionsById: new Map<string, string[]>(),
}));
vi.mock('@/components/Combobox', async (importOriginal) => {
  const { default: Combobox } =
    await importOriginal<typeof import('@/components/Combobox')>();
  return {
    default: (props: React.ComponentProps<typeof Combobox>) => {
      if (props.id) optionsById.set(props.id, props.options);
      return <Combobox {...props} />;
    },
  };
});

const html = (node: React.ReactNode) => renderToStaticMarkup(node);

describe('ExchangeForm', () => {
  it('renders gave/got sections for a fresh draft', () => {
    const out = html(
      <ExchangeForm
        draft={initDraft({ date: '2026-06-29' }, 'USD')}
        dispatch={() => {}}
        accounts={[]}
        payees={[]}
        defaultCurrency="USD"
      />
    );
    expect(out).toContain('Gave');
    expect(out).toContain('Got');
  });

  it('lists an equity account as an existing account to pay from', () => {
    const out = html(
      <ExchangeForm
        draft={initDraft({ date: '2026-06-29' }, 'USD')}
        dispatch={() => {}}
        accounts={[
          'Assets:Bank',
          'Equity:Samin',
          'Liabilities:Payable:Bashir',
          'Expenses:Fees',
        ]}
        payees={[]}
        defaultCurrency="USD"
      />
    );
    const optionsOf = (label: string) => {
      const id = new RegExp(`<label[^>]*for="([^"]+)"[^>]*>${label}<`).exec(
        out
      )?.[1];
      return id ? optionsById.get(id) : undefined;
    };
    expect(optionsOf('From')).toEqual([
      'Assets:Bank',
      'Liabilities:Payable:Bashir',
      'Equity:Samin',
    ]);
    expect(optionsOf('Into')).toEqual([
      'Assets:Bank',
      'Liabilities:Payable:Bashir',
    ]);
  });
});
