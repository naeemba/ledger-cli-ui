// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { ExtraItemsField } from './ExtraItemsField';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

// The real Combobox, with the props of the last one rendered kept.
const { combobox } = vi.hoisted(() => ({
  combobox: {
    freeTextValue: undefined as ((typed: string) => string) | undefined,
  },
}));
vi.mock('@/components/Combobox', async (importOriginal) => {
  const { default: Combobox } =
    await importOriginal<typeof import('@/components/Combobox')>();
  return {
    default: (props: React.ComponentProps<typeof Combobox>) => {
      combobox.freeTextValue = props.freeTextValue;
      return <Combobox {...props} />;
    },
  };
});

const html = (node: React.ReactNode) => renderToStaticMarkup(node);

describe('ExtraItemsField', () => {
  it('renders one row per item with its account and amount', () => {
    const out = html(
      <ExtraItemsField
        items={[
          { account: 'Expenses:Tips', amount: '20', currency: 'USD' },
          { account: 'Expenses:Fees', amount: '2', currency: 'EUR' },
        ]}
        accounts={['Expenses:Tips', 'Expenses:Fees']}
        defaultCurrency="USD"
        baseCount={2}
        onChange={() => {}}
      />
    );
    expect(out).toContain('Extra items');
    expect(out).toContain('Expenses:Tips');
    expect(out).toContain('20');
    expect(out).toContain('Expenses:Fees');
  });

  it('renders only the add button when empty', () => {
    const out = html(
      <ExtraItemsField
        items={[]}
        accounts={[]}
        defaultCurrency="USD"
        baseCount={2}
        onChange={() => {}}
      />
    );
    expect(out).toContain('Add item');
  });

  it('disables adding when the posting cap is reached', () => {
    const items = Array.from({ length: 48 }, () => ({
      account: 'Expenses:Fees',
      amount: '1',
      currency: 'USD',
    }));
    const out = html(
      <ExtraItemsField
        items={items}
        accounts={['Expenses:Fees']}
        defaultCurrency="USD"
        baseCount={2}
        onChange={() => {}}
      />
    );
    expect(out).toContain('disabled');
    expect(out).toContain('limit');
  });

  it('creates a typed account name under Expenses', () => {
    html(
      <ExtraItemsField
        items={[{ account: '', amount: '', currency: 'USD' }]}
        accounts={['Expenses:Tips']}
        defaultCurrency="USD"
        baseCount={2}
        onChange={() => {}}
      />
    );
    expect(combobox.freeTextValue?.('Fees')).toBe('Expenses:Fees');
  });
});

describe('ExtraItemsField, read by a screen reader', () => {
  it('names each row account picker and amount', async () => {
    await renderInDom(
      <ExtraItemsField
        items={[{ account: '', amount: '', currency: 'USD' }]}
        accounts={['Expenses:Tips']}
        defaultCurrency="USD"
        baseCount={2}
        onChange={() => {}}
      />
    );
    expect(screen.getByRole('combobox', { name: 'Account' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Amount' })).toBeTruthy();
  });
});
