import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import RecurringPage from './page';
import { parseRecurringFile } from '@/lib/journal/recurring';

// Both rules were posted today, so neither comes round again within 30 days.
const POSTED_RULES = `~ every 1 months from 2026/01/05
    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DJC
    ; :handled: 2026-07-05
    Expenses:Netflix                            USD 15
    Assets:Checking                             USD -15

~ every 1 years from 2025/07/05
    ; :uid: 01HZX5G5KJDS9HQRYK8E5T0DKZ
    ; :handled: 2026-07-05
    Expenses:Insurance                          USD 300
    Assets:Checking                             USD -300
`;

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'test-user' }),
}));
vi.mock('@/lib/journal', () => ({
  journalRepository: {},
  journalService: {
    listRecurring: async () => parseRecurringFile('main.ledger', POSTED_RULES),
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

it('shows the next due date of a posted rule, however far off it is', async () => {
  const html = renderToStaticMarkup(await RecurringPage());
  const nextDueCells = [
    ...html.matchAll(/<tr class="border-t">(.*?)<\/tr>/g),
  ].map(([, row]) => [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)][3][1]);
  expect(nextDueCells).toEqual(['2026-08-05', '2027-07-05']);
});
