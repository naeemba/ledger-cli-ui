import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuickEntryContext } from './quickEntryKit';
import { settleSpec } from './quickEntryPeopleSpecs';
import type { OpenBalance } from '@/features/debts/parse';

const { personBalancesAction, pickName } = vi.hoisted(() => ({
  personBalancesAction: vi.fn<(person: string) => Promise<OpenBalance[]>>(),
  pickName: { current: (_name: string) => {} },
}));

vi.mock('@/features/debts/actions/personBalances', () => ({
  personBalancesAction,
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

const owes = (commodity: string): OpenBalance => ({
  quantity: -300,
  commodity,
  amount: `${commodity} 300`,
  magnitude: '300',
  direction: 'you-owe',
});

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

// Leaves out the reset that comes with the pick itself.
const currencyUpdates = () =>
  update.mock.calls.filter(
    ([patch]) => 'currency' in patch && !('person' in patch)
  );

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('settle up defaults the debt currency from the person', () => {
  beforeEach(() => {
    update.mockReset();
    personBalancesAction.mockReset();
    renderForm();
  });

  it('one currency sets it', async () => {
    personBalancesAction.mockResolvedValue([owes('AUD')]);
    pickName.current('Alex');
    await flush();
    expect(currencyUpdates()).toEqual([
      [{ amount: '300', currency: 'AUD', direction: 'you-paid-them' }],
    ]);
  });

  it('several currencies leave the pick to the user', async () => {
    personBalancesAction.mockResolvedValue([owes('AUD'), owes('USDT')]);
    pickName.current('Alex');
    await flush();
    expect(currencyUpdates()).toEqual([]);
  });

  it('a name nobody has a debt with asks nothing', async () => {
    pickName.current('Stranger');
    await flush();
    expect(personBalancesAction).not.toHaveBeenCalled();
  });

  it('a reply for a name since changed is dropped', async () => {
    let answerAlex: (balances: OpenBalance[]) => void = () => {};
    personBalancesAction
      .mockReturnValueOnce(new Promise((resolve) => (answerAlex = resolve)))
      .mockResolvedValueOnce([owes('AUD'), owes('USDT')]);
    pickName.current('Alex');
    pickName.current('Bashir');
    answerAlex([owes('AUD')]);
    await flush();
    expect(currencyUpdates()).toEqual([]);
  });
});
