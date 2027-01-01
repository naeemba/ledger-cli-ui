import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import Monthly from './page';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

const JOURNAL = `${TINY_HOLDING_JOURNAL}
2026/07/05 Salary
    Assets:Wallet             BTC 3.00
    Income:Salary

2026/08/06 Tax withheld
    Expenses:Income Tax       BTC 0.50
    Equity:Opening
`;

vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) =>
    withLedgerJournal(JOURNAL, (ledger) => ledger(args)),
}));
vi.mock('@/lib/settings', () => ({ getBaseCurrency: async () => 'BTC' }));
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'user', name: 'Owner' }),
}));
vi.mock('@/lib/savedViews', () => ({
  savedViewService: { listNames: async () => [] },
}));
vi.mock('@/features/savedViews/SaveViewButton', () => ({
  default: () => null,
}));

it('shows a balance whose converted total rounds to zero in its header (ledger 3.4.1)', async () => {
  const params = Promise.resolve({
    account: encodeURIComponent('Assets:Tangem Second'),
  });
  const html = renderToStaticMarkup(await Monthly({ params }));
  // The months table below the header prints the same figure.
  const [header] = html.split('<table');
  expect(header).toContain('Assets:Tangem Second');
  expect(header).toContain('0.00000003');
});

it('leaves out an account in another section whose name contains this one (ledger 3.4.1)', async () => {
  const params = Promise.resolve({ account: 'Income' });
  const html = renderToStaticMarkup(await Monthly({ params }));
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  expect(text.split(' Month ')[0]).toBe(
    ' Monthly report Income Balance BTC (3.00)'
  );
  expect(text).toContain('July 2026');
  expect(text).not.toContain('August 2026');
});
