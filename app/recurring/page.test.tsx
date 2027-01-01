// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import RecurringPage from './page';
import { parseRecurringFile } from '@/lib/journal/recurring';

// Today is 2026-07-05. The first two rules were posted today, so neither comes
// round again within 30 days; the third was last posted in April; the fourth
// has no start date to count from; the fifth was written by hand, with no uid.
const RULES = `~ every 1 months from 2026/01/05
    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC
    ; :handled: 2026-07-05
    Expenses:Netflix                            USD 15
    Assets:Checking                             USD -15

~ every 1 years from 2025/07/05
    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DKZ
    ; :handled: 2026-07-05
    Expenses:Insurance                          USD 300
    Assets:Checking                             USD -300

~ every 1 months from 2026/02/05
    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DMA
    ; :handled: 2026-04-05
    Expenses:Rent                               USD 900
    Assets:Checking                             USD -900

~ Monthly
    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DNB
    Expenses:Gym                                USD 40
    Assets:Checking                             USD -40

~ every 1 months from 2026/01/20
    Expenses:Phone                              USD 25
    Assets:Checking                             USD -25
`;

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'test-user' }),
}));
vi.mock('@/lib/journal', () => ({
  journalRepository: {},
  journalService: {
    listRecurring: async () => parseRecurringFile('main.ledger', RULES),
  },
}));
vi.mock('@/lib/settings', () => ({ getBaseCurrency: async () => 'USD' }));
vi.mock('@/lib/transactions/suggestions', () => ({
  getAccountSuggestions: async () => [],
}));
vi.mock('@/features/notebook/loadNotebook', () => ({
  loadLastPaidFrom: async () => ({ account: '', commodity: '' }),
}));
vi.mock('@/features/recurring/actions/createRecurring', () => ({
  createRecurringAction: vi.fn(),
}));
vi.mock('@/features/recurring/actions/deleteRecurring', () => ({
  deleteRecurringAction: vi.fn(),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 6, 5, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

it.each([
  [
    'the next date of a posted monthly rule',
    'every 1 months from 2026/01/05',
    '2026-08-05',
  ],
  [
    'the next date of a posted yearly rule, however far off it is',
    'every 1 years from 2025/07/05',
    '2027-07-05',
  ],
  [
    'the oldest unhandled date of an overdue rule',
    'every 1 months from 2026/02/05',
    '2026-05-05',
  ],
  [
    'an unsupported schedule for a rule with no start date',
    'Monthly',
    'unsupported schedule',
  ],
  [
    'the next date of a rule without a uid',
    'every 1 months from 2026/01/20',
    '2026-07-20',
  ],
])('shows %s as next due', async (_case, period, nextDue) => {
  document.body.innerHTML = renderToStaticMarkup(await RecurringPage());
  const rows = [...document.querySelectorAll('tbody tr')].map((row) =>
    [...row.querySelectorAll('td')].map((cell) => cell.textContent)
  );
  const row = rows.find(([repeats]) => repeats === period);
  expect(row?.[3]).toBe(nextDue);
});
