import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import Balance from './page';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) =>
    withLedgerJournal(TINY_HOLDING_JOURNAL, (ledger) => ledger(args)),
}));
vi.mock('@/lib/settings', () => ({ getBaseCurrency: async () => 'BTC' }));

it('lists an account whose converted total rounds to zero, and not an emptied one (ledger 3.4.1)', async () => {
  const html = renderToStaticMarkup(await Balance());
  expect(html).toContain('Assets:Tangem First');
  expect(html).not.toContain('Assets:Emptied');
  expect(html).toContain('Assets:Tangem Second');
  expect(html).toContain('BTC\u00a00.00000003');
});
