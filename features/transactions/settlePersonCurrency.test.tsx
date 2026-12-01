import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuickEntryContext } from './quickEntryKit';
import { settleSpec } from './quickEntryPeopleSpecs';

const { personCurrenciesAction, pickName } = vi.hoisted(() => ({
  personCurrenciesAction: vi.fn<(person: string) => Promise<string[]>>(),
  pickName: { current: (_name: string) => {} },
}));

vi.mock('@/features/debts/actions/personCurrencies', () => ({
  personCurrenciesAction,
}));

// Keep the Name combobox's onChange so a test can "pick" a person.
vi.mock('@/components/Combobox', () => ({
  default: ({
    onChange,
    placeholder,
  }: {
    onChange: (value: string) => void;
    placeholder?: string;
  }) => {
    if (placeholder === 'e.g. Alex') pickName.current = onChange;
    return null;
  },
}));

const ctx: QuickEntryContext = {
  accounts: [
    'Assets:Checking',
    'Liabilities:Payable:Alex',
    'Liabilities:Payable:Bashir',
  ],
  defaultCurrency: 'USD',
};

const update = vi.fn();

const renderForm = () => {
  const Fields = settleSpec.Fields;
  renderToStaticMarkup(
    <Fields
      fields={settleSpec.makeEmpty(ctx)}
      update={update}
      accounts={ctx.accounts}
      defaultCurrency={ctx.defaultCurrency}
    />
  );
};

const currencyUpdates = () =>
  update.mock.calls.filter(([patch]) => 'currency' in patch);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('settle up defaults the debt currency from the person', () => {
  beforeEach(() => {
    update.mockReset();
    personCurrenciesAction.mockReset();
    renderForm();
  });

  it('one currency sets it', async () => {
    personCurrenciesAction.mockResolvedValue(['AUD']);
    pickName.current('Alex');
    await flush();
    expect(currencyUpdates()).toEqual([[{ currency: 'AUD' }]]);
  });

  it('several currencies leave the pick to the user', async () => {
    personCurrenciesAction.mockResolvedValue(['AUD', 'USDT']);
    pickName.current('Alex');
    await flush();
    expect(currencyUpdates()).toEqual([]);
  });

  it('a name nobody has a debt with asks nothing', async () => {
    pickName.current('Stranger');
    await flush();
    expect(personCurrenciesAction).not.toHaveBeenCalled();
  });

  it('a reply for a name since changed is dropped', async () => {
    let answerAlex: (currencies: string[]) => void = () => {};
    personCurrenciesAction
      .mockReturnValueOnce(new Promise((resolve) => (answerAlex = resolve)))
      .mockResolvedValueOnce(['AUD', 'USDT']);
    pickName.current('Alex');
    pickName.current('Bashir');
    answerAlex(['AUD']);
    await flush();
    expect(currencyUpdates()).toEqual([]);
  });
});
