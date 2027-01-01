import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import Account from './page';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) =>
    withLedgerJournal(TINY_HOLDING_JOURNAL, (ledger) => ledger(args)),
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

it('shows a balance whose converted total rounds to zero, above its entries (ledger 3.4.1)', async () => {
  const params = Promise.resolve({
    account: encodeURIComponent('Assets:Tangem Second'),
  });
  const html = renderToStaticMarkup(await Account({ params }));
  expect(html).toContain('Opening balances');
  expect(html).toContain('USDT\u00a00.00315853');
  expect(html).toContain('BTC\u00a00.00000003');
});
