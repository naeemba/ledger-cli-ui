import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Debts from './Debts';
import PersonDebts from './PersonDebts';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

// Nima owes KIRT 40,000 (USD 0.40). Omid's two currencies convert to exactly
// zero together. Sima has paid everything back.
const JOURNAL = `P 2026/01/01 USD 100000 KIRT

2026/01/10 Lent Nima
    Assets:Receivable:Nima       KIRT 40,000
    Assets:Cash

2026/01/11 Lent Omid Kirt
    Assets:Receivable:Omid       KIRT 100,000
    Assets:Cash

2026/01/12 Omid lent me
    Assets:Receivable:Omid       USD -1.00
    Assets:Cash

2026/01/13 Lent Sima
    Assets:Receivable:Sima       KIRT 40,000
    Assets:Cash

2026/01/14 Sima paid it back
    Assets:Receivable:Sima       KIRT -40,000
    Assets:Cash
`;

vi.mock('@/utils/runLedger', () => ({
  default: (args: string[]) =>
    withLedgerJournal(JOURNAL, (ledger) => ledger(args)),
}));
const getBaseCurrency = vi.hoisted(() => vi.fn());
vi.mock('@/lib/settings', () => ({ getBaseCurrency }));
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'user', name: 'Owner' }),
}));
vi.mock('@/features/debtShare', () => ({
  ShareControls: () => null,
  SharedLinksList: () => null,
  loadShareLink: async () => null,
  loadSharedLinks: async () => [],
  toSharedLink: () => null,
}));
vi.mock('@/features/transactions/row/RegisterList', () => ({
  default: () => null,
}));

beforeEach(() => getBaseCurrency.mockResolvedValue('USD'));

const personPage = async (person: string) =>
  renderToStaticMarkup(await PersonDebts({ person }));

describe('a debt that is next to nothing in the base currency (ledger 3.4.1)', () => {
  it('is on the Debts list, and a settled person is not', async () => {
    const html = renderToStaticMarkup(await Debts());
    expect(html).toContain('2 open balances');
    expect(html).toContain('USD 0.40');
    expect(html).toContain('KIRT 40,000');
    expect(html).toContain('net to zero in USD');
    expect(html).not.toContain('Sima');
  });

  it("is open on the person's page", async () => {
    const nima = await personPage('Nima');
    expect(nima).toContain('Owes you');
    expect(nima).toContain('USD 0.40');
    expect(nima).not.toContain('Settled');

    const omid = await personPage('Omid');
    expect(omid).toContain('net to zero in USD');
    expect(omid).toContain('KIRT 100,000');
    expect(omid).not.toContain('Settled');
  });

  it("says the currencies net to zero in the user's own base", async () => {
    getBaseCurrency.mockResolvedValue('KIRT');
    const sentence =
      'These balances net to zero in KIRT, but each currency is still open.';
    expect(renderToStaticMarkup(await Debts())).toContain(sentence);
    expect(await personPage('Omid')).toContain(sentence);
  });

  it('reads Settled once every currency is back to zero', async () => {
    expect(await personPage('Sima')).toContain('Settled');
  });
});
