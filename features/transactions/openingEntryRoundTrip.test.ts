// An opening entry (Equity:Opening Balances -> one asset) opens in the Transfer
// form. Opening it and saving with no changes must write back the very bytes
// the journal held: the uid comment, the amounts and their precision.
import { describe, expect, it } from 'vitest';
import { pickEditSurface } from './editSurface';
import { initDraft } from './entry/draftReducer';
import { resolvedPayee } from './quickEntryKit';
import { parseJournalFile } from '@/lib/journal/parser';
import {
  formatTransaction,
  transactionDraftSchemaFor,
} from '@/lib/transactions/schema';

// Load the way the edit dialog loads, save the way updateTransaction saves.
const openInFormAndSaveUnchanged = (block: string) => {
  const [transaction] = parseJournalFile('main.ledger', `${block}\n`);
  const draft = initDraft(
    transaction.withDefaultCurrency('USD').toWire('edit'),
    'USD'
  );
  const surface = pickEditSurface(draft);
  if (surface.kind !== 'type') throw new Error('expected a type form');
  const { spec, fields } = surface;
  const compiled = spec.compile(
    { ...fields, payee: resolvedPayee(spec, fields) },
    { defaultCurrency: 'USD' }
  );
  const wire = JSON.parse(JSON.stringify(compiled.toWire('edit')));
  return {
    kind: spec.kind,
    saved: formatTransaction(
      transactionDraftSchemaFor(transaction.postings).parse(wire)
    ),
  };
};

describe('an opening entry saved unchanged from the Transfer form', () => {
  it.each([
    [
      'two decimals with a trailing zero',
      `2026-01-01 * Opening Balances
    ; :uid: 3f2a9c1e-0b7d-4e8a-9c55-1d2e3f4a5b6c
    Assets:Checking                             USD 1234.50
    Equity:Opening Balances                     USD -1234.50`,
    ],
    [
      'three decimals, a note and no cleared mark',
      `2026-01-01 Opening Balances
    ; :uid: 7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e
    ; carried over from the old book
    Assets:Cash:Wallet                          IRR 0.125
    Equity:Opening Balances                     IRR -0.125`,
    ],
  ])('writes back byte-identical text: %s', (_label, block) => {
    const { kind, saved } = openInFormAndSaveUnchanged(block);
    expect(kind).toBe('transfer');
    expect(saved).toBe(block);
  });
});
