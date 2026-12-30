import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import NotebookPeople from './NotebookPeople';
import { loadPeople } from './notebookLedger';
import type { DebtAmount } from '@/features/debts/parse';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

const runLedger = vi.hoisted(() => vi.fn());
vi.mock('@/utils/runLedger', () => ({ default: runLedger }));

const net = (direction: DebtAmount['direction']): DebtAmount => ({
  commodity: 'USD',
  amount: 'USD 1,874.87',
  direction,
});

// The span holding the amount itself, with its classes.
const amountSpan = (direction: DebtAmount['direction']): string => {
  const html = renderToStaticMarkup(
    <NotebookPeople
      people={{ net: net(direction), lines: [], cancelsOut: false }}
    />
  );
  const match = html.match(/<span class="([^"]*)">USD 1,874.87<\/span>/);
  if (!match) throw new Error(`no amount span in ${html}`);
  return match[1];
};

// The tile as it reads for a journal, in USD.
const tileFor = (journal: string): Promise<string> =>
  withLedgerJournal(journal, async (run) => {
    // The real `runLedger` sorts by date unless told not to.
    runLedger.mockImplementation(
      (args: string[], options?: { sortByDate?: boolean }) =>
        run([
          ...((options?.sortByDate ?? true) ? ['--sort', '-date'] : []),
          ...args,
        ])
    );
    return renderToStaticMarkup(
      <NotebookPeople people={await loadPeople('USD', run)} />
    );
  });

const KIRT_AGAINST_USD = `P 2026/12/01 USD 100000 KIRT

2026/12/02 lent
    Assets:Receivable:Ali   KIRT 100000
    Assets:Cash

2026/12/03 borrowed
    Assets:Bank
    Liabilities:Payable:Ali   USD -1.00
`;

const TWO_PEOPLE = `2026/12/02 lent
    Assets:Receivable:Ali   USD 100.00
    Assets:Bank

2026/12/03 borrowed
    Assets:Bank
    Liabilities:Payable:Sara   USD -100.00
`;

const REPAID = `2026/12/02 lent
    Assets:Receivable:Ali   USD 100.00
    Assets:Bank

2026/12/03 repaid
    Assets:Bank
    Assets:Receivable:Ali   USD -100.00
`;

describe('NotebookPeople', () => {
  it('shows the amount in red when you owe', () => {
    const classes = amountSpan('you-owe');
    expect(classes).toContain('text-negative');
    expect(classes).not.toContain('text-positive');
  });

  it('shows the amount in green when you are owed', () => {
    const classes = amountSpan('owes-you');
    expect(classes).toContain('text-positive');
    expect(classes).not.toContain('text-negative');
  });

  it.each([
    ['one person in two currencies', KIRT_AGAINST_USD],
    ['two people in one currency', TWO_PEOPLE],
  ])('says open debts net to zero: %s', async (_, journal) => {
    const html = await tileFor(journal);
    expect(html).not.toContain('All settled');
    expect(html).toMatch(/net to zero/i);
  });

  it('says all settled once every debt is repaid', async () => {
    expect(await tileFor(REPAID)).toContain('All settled');
  });

  it('fails the tile when the open debts cannot be listed', () =>
    withLedgerJournal(TWO_PEOPLE, async (run) => {
      runLedger.mockRejectedValue(new Error('debts lookup failed'));
      await expect(loadPeople('USD', run)).rejects.toThrow(
        'debts lookup failed'
      );
    }));
});
