import { renderToStaticMarkup } from 'react-dom/server';
import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import RecurringView from './RecurringView';
import BudgetsView from '@/features/budgets/BudgetsView';
import type { JournalLayout } from '@/lib/journal';
import { getBaseCurrency } from '@/lib/settings/getBaseCurrency';
import { hermeticLedgerInvocation } from '@/utils/hermeticLedger';

// A base saved as the alias `AUD`, against a journal whose owner's
// price-db.ledger declares `AU$` with that alias and holds the prices: the
// Recurring and Budget forms open a line in AU$, the name ledger prints.

const PRICE_DB = `commodity AU$
    alias AUD
commodity KIRT
    alias Kirt

P 2026-01-01 USD 1.50 AU$
P 2026-01-01 KIRT 10.00 AU$
`;

const MAIN = `2026-01-01 Opening
    Assets:Bank    1000.00 AUD
    Assets:Cash    500 USD
    Assets:Coin    10 Kirt
    Equity:Opening
`;

const { layout } = vi.hoisted(() => ({ layout: {} as JournalLayout }));

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock('next/cache', () => ({
  unstable_cache: (read: unknown) => read,
}));
vi.mock('@/lib/auth/require-user', () => ({
  getOptionalUser: async () => ({ id: 'alice' }),
}));
vi.mock('@/lib/settings/instances', () => ({
  userSettingRepository: { get: async () => ({ baseCurrency: 'AUD' }) },
}));
vi.mock('@/lib/journal', () => ({
  journalRepository: {
    pullAndResolveLayout: async () => ({ fingerprint: 'f', layout }),
    readFile: (file: string) => fs.readFile(file, 'utf8'),
  },
}));

vi.mock('./actions/createRecurring', () => ({
  createRecurringAction: vi.fn(),
}));
vi.mock('./actions/deleteRecurring', () => ({
  deleteRecurringAction: vi.fn(),
}));
vi.mock('@/features/budgets/actions/createBudget', () => ({
  createBudgetAction: vi.fn(),
}));
vi.mock('@/features/budgets/actions/deleteBudget', () => ({
  deleteBudgetAction: vi.fn(),
}));
vi.mock('@/components/Combobox', () => ({ default: () => null }));
const { currencyPickers } = vi.hoisted(() => ({
  currencyPickers: [] as { value?: string }[],
}));
vi.mock('@/components/CommodityCombobox', () => ({
  default: (props: { value?: string }) => {
    currencyPickers.push(props);
    return null;
  },
}));

const NO_EXPENSE_YET = { account: '', commodity: '' };
const ACCOUNTS = ['Expenses:Food', 'Assets:Bank'];

beforeAll(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aliased-base-'));
  await fs.writeFile(path.join(dir, 'main.ledger'), MAIN);
  await fs.writeFile(path.join(dir, 'price-db.ledger'), PRICE_DB);
  Object.assign(layout, {
    dir,
    mainFile: 'main.ledger',
    mainPath: path.join(dir, 'main.ledger'),
    priceDbPath: null,
    userPriceDbPath: path.join(dir, 'price-db.ledger'),
  });
});

afterAll(() => fs.rm(layout.dir, { recursive: true, force: true }));

// Not withLedgerJournal: it reads the journal first, and ledger aborts on an
// alias whose name the journal already used. The owner's file goes first, as
// runLedger loads it.
const balance = async (exchange: string) => {
  const { args, env } = hermeticLedgerInvocation(
    layout.mainPath,
    null,
    layout.userPriceDbPath
  );
  const { stdout } = await promisify(execFile)(
    'ledger',
    [...args, 'balance', 'Assets', '-X', exchange],
    { env }
  );
  return stdout;
};

describe('a base currency saved as an alias', () => {
  it('is named by its commodity, and ledger values in it as in the alias', async () => {
    const base = await getBaseCurrency();
    expect(base).toBe('AU$');
    const figures = await balance(base);
    expect(figures).toContain('1850.00 AU$');
    expect(await balance('AUD')).toBe(figures);
  });

  it('opens the Recurring form on a line in AU$', async () => {
    currencyPickers.length = 0;
    renderToStaticMarkup(
      <RecurringView
        rows={[]}
        baseCurrency={await getBaseCurrency()}
        accounts={ACCOUNTS}
        paidFrom={NO_EXPENSE_YET}
      />
    );
    expect(currencyPickers[0]?.value).toBe('AU$');
  });

  it('opens the Budget form on a line in AU$', async () => {
    currencyPickers.length = 0;
    renderToStaticMarkup(
      <BudgetsView
        report={{ month: [], yearToDate: [], unbudgeted: [] }}
        lines={[]}
        baseCurrency={await getBaseCurrency()}
        accounts={ACCOUNTS}
        paidFrom={NO_EXPENSE_YET}
      />
    );
    expect(currencyPickers[0]?.value).toBe('AU$');
  });
});
