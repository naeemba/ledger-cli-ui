// An opening entry (Equity:Opening Balances -> one asset) opens in the Transfer
// form. Opening one written the way the app writes entries and saving with no
// changes must write back the very same bytes: the uid comment, the amounts and
// their precision. Other spellings are normalised by formatTransaction, as on
// every edit; an entry the form cannot reproduce must open in Raw instead.
import { describe, expect, it } from 'vitest';
import { pickEditSurface } from './editSurface';
import { initDraft, serializeDraftJson } from './entry/draftReducer';
import { resolvedPayee } from './quickEntryKit';
import { parseJournalFile } from '@/lib/journal/parser';
import {
  formatTransaction,
  transactionDraftSchemaFor,
} from '@/lib/transactions/schema';

const NO_ALIASES = new Map<string, string>();

// Load the way loadTransactionForEditAction loads and the dialog routes.
const openForEdit = (block: string) => {
  const [transaction] = parseJournalFile('main.ledger', `${block}\n`);
  const draft = initDraft(
    transaction
      .withCommodityNames(NO_ALIASES)
      .withDefaultCurrency('USD')
      .toWire('edit'),
    'USD'
  );
  return { transaction, surface: pickEditSurface(draft) };
};

// Save the form's draft the way the dialog sends it and updateTransaction
// writes it.
const openInFormAndSaveUnchanged = (block: string) => {
  const { transaction, surface } = openForEdit(block);
  if (surface.kind !== 'type') throw new Error('expected a type form');
  const { spec, fields } = surface;
  const compiled = spec.compile(
    { ...fields, payee: resolvedPayee(spec, fields) },
    { defaultCurrency: 'USD' }
  );
  return {
    kind: spec.kind,
    saved: formatTransaction(
      transactionDraftSchemaFor(transaction.postings).parse(
        JSON.parse(serializeDraftJson(compiled, 'edit'))
      )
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
      'three decimals, a note and no status mark',
      `2026-01-01 Opening Balances
    ; :uid: 7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e
    ; carried over from the old book
    Assets:Cash:Wallet                          IRR 0.125
    Equity:Opening Balances                     IRR -0.125`,
    ],
    [
      'pending, with no uid',
      `2026-01-01 ! Opening Balances
    Assets:Checking                             USD 10.00
    Equity:Opening Balances                     USD -10.00`,
    ],
  ])('writes back byte-identical text: %s', (_label, block) => {
    const { kind, saved } = openInFormAndSaveUnchanged(block);
    expect(kind).toBe('transfer');
    expect(saved).toBe(block);
  });

  it('normalises a commodity written after the amount, as every edit does', () => {
    const { saved } = openInFormAndSaveUnchanged(`2026-01-01 Opening Balances
    Assets:Checking    1234.50 USD
    Equity:Opening Balances    -1234.50 USD`);
    expect(saved).toBe(`2026-01-01 Opening Balances
    Assets:Checking                             USD 1234.50
    Equity:Opening Balances                     USD -1234.50`);
  });

  it.each([
    [
      'a blank Equity amount, which compile would fill in',
      `2026-01-01 Opening Balances
    Assets:Checking                             USD 1234.50
    Equity:Opening Balances`,
    ],
    [
      'the Equity posting first, which compile would reorder',
      `2026-01-01 Opening Balances
    Equity:Opening Balances                     USD -1234.50
    Assets:Checking                             USD 1234.50`,
    ],
  ])('opens in Raw rather than rewriting it: %s', (_label, block) => {
    expect(openForEdit(block).surface.kind).toBe('raw');
  });
});
