import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import Balance from './page';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import { TINY_HOLDING_JOURNAL } from '@/lib/test-utils/tinyHoldingJournal';

// The owner's base, at a rate near theirs: USDT 0.00315853 is worth 376 KIRT,
// and the 0.000001 beside it rounds to zero.
const KIRT_JOURNAL = `commodity KIRT
    format 1,000 KIRT
commodity USDT
    format USDT 1.00

P 2026/07/01 USDT 119,042 KIRT
P 2026/07/01 BTC 10,000,000,000 KIRT

2026/07/02 Opening balances
    Assets:Tangem First       BTC 0.91
    Assets:Tangem Second      USDT 0.00315853
    Assets:Tangem Third       USDT 0.000001
    Assets:Emptied            USDT 5
    Equity:Opening

2026/07/03 Spent
    Assets:Emptied            USDT -5
    Equity:Opening
`;

const books = vi.hoisted(() => ({ journal: '', base: '' }));
vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) =>
    withLedgerJournal(books.journal, (ledger) => ledger(args)),
}));
vi.mock('@/lib/settings', () => ({ getBaseCurrency: async () => books.base }));

beforeEach(() => {
  books.journal = TINY_HOLDING_JOURNAL;
  books.base = 'BTC';
});

it('lists an account whose converted total rounds to zero, and not an emptied one (ledger 3.4.1)', async () => {
  const html = renderToStaticMarkup(await Balance());
  expect(html).toContain('Assets:Tangem First');
  expect(html).not.toContain('Assets:Emptied');
  expect(html).toContain('Assets:Tangem Second');
  expect(html).toContain('BTC\u00a00.00000003');
});

it('shows a tiny holding in KIRT when that is the base (ledger 3.4.1)', async () => {
  books.journal = KIRT_JOURNAL;
  books.base = 'KIRT';
  const html = renderToStaticMarkup(await Balance());
  const cells = [...html.matchAll(/<tr>(.*?)<\/tr>/g)].slice(1).map(([, row]) =>
    row
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
  expect(cells).toEqual([
    'Assets KIRT 9,100,000,376',
    'Assets:Tangem First KIRT 9,100,000,000',
    'Assets:Tangem Second KIRT 376',
    'Assets:Tangem Third KIRT 0.119042',
  ]);
});
