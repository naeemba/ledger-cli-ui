import { describe, expect, it } from 'vitest';
import { parseJournalFile } from './parser';
import { withLedgerJournal } from '@/lib/test-utils/ledger';
import {
  formatTransaction,
  transactionDraftSchemaFor,
} from '@/lib/transactions/schema';

// What an edit saved unchanged writes back: the parsed transaction, loaded the
// way the edit page and dialog load it (base USD stamped), validated and
// formatted the way an edit is.
const savedUnchanged = (journal: string): string => {
  const [transaction] = parseJournalFile('main.ledger', journal);
  return formatTransaction(
    transactionDraftSchemaFor(transaction.postings).parse(
      transaction.withDefaultCurrency('USD').toWire('edit')
    )
  );
};

const LUNCH = `2026-01-02 Lunch
    Expenses:Food    10
    Assets:Bank
`;

// The aliased spelling, which ledger folds into KIRT.
const KIRT_LUNCH = `2026-01-03 Kirt lunch
    Expenses:Food    5 Kirt
    Assets:Bank
`;

// Prices kept apart from the journal, declaring the aliased default.
const PRICE_DB = `commodity USD
commodity KIRT
    alias Kirt
    default
P 2026-01-01 USD 1000 KIRT
`;

const COMMODITY_AND_QUANTITY = [
  'reg',
  'Expenses:Food',
  '--format',
  '%(commodity(scrub(amount)))|%(quantity(scrub(amount)))\n',
];

describe('editing a commodity-less amount', () => {
  it('saves it back bare when the journal declares a default', async () => {
    const saved = savedUnchanged(LUNCH);
    expect(saved).toMatch(/Expenses:Food\s+10$/m);
    // ledger reads the saved amount as it read the original: commodity-less,
    // not KIRT and not USD.
    for (const text of [LUNCH, `${saved}\n`]) {
      await withLedgerJournal(
        `include price-db.ledger\n\n${text}\n${KIRT_LUNCH}`,
        async (run) => {
          expect(await run(COMMODITY_AND_QUANTITY)).toBe('|10\nKIRT|5\n');
        },
        { 'price-db.ledger': PRICE_DB }
      );
    }
  });

  it('saves it back bare when no default is declared', async () => {
    const saved = savedUnchanged(LUNCH);
    await withLedgerJournal(`commodity USD\n\n${saved}\n`, async (run) => {
      expect(await run(COMMODITY_AND_QUANTITY)).toBe('|10\n');
    });
  });
});
