// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { RawEditBody } from './RawEditBody';
import { saveDialogDraft } from './saveDialogDraft';
import { Dialog } from '@/components/ui/dialog';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { CURRENCY_REQUIRED } from '@/lib/transactions/schema';

// CodeMirror re-enters its own update on happy-dom's selection events.
vi.mock('./entry/LedgerEditor', () => ({ LedgerEditor: () => null }));
// The server's refusal of a copy whose amount has no commodity: by field
// alone, with no form error.
vi.mock('./actions', () => ({
  createTransactionAction: vi.fn(async () => ({
    ok: false,
    fieldErrors: { 'postings.0.currency': CURRENCY_REQUIRED },
  })),
}));

// A copy as asDuplicate leaves it: unmarked, with no uid.
const copy = {
  ok: true as const,
  draft: {
    date: '2026-01-15',
    payee: 'Lunch',
    status: 'none' as const,
    postings: [
      { account: 'Expenses:Food', amount: '12', currency: '' },
      { account: 'Assets:Checking', amount: '', currency: '' },
    ],
  },
  fingerprint: 'abc',
  accounts: [],
  payees: [],
  defaultCurrency: 'USD',
  currencies: ['USD'],
  usesDecimalComma: false,
};

const renderDuplicate = () =>
  renderInDom(
    <Dialog open>
      <RawEditBody
        title="📋 Duplicate transaction"
        saveLabel="Save copy"
        loaded={copy}
        seedDirty={false}
        onSave={(draft) =>
          saveDialogDraft(
            { mode: 'duplicate', uid: 'uid-1' },
            copy,
            draft,
            vi.fn()
          )
        }
        onDone={vi.fn()}
        onDirtyChange={vi.fn()}
      />
    </Dialog>
  );

describe('RawEditBody', () => {
  it("shows the server's reason when a Duplicate is refused for a missing currency", async () => {
    await renderDuplicate();
    expect(document.body.textContent).not.toContain(CURRENCY_REQUIRED);

    const saveCopy = [...document.querySelectorAll('button')].find(
      (button) => button.textContent === 'Save copy'
    )!;
    await act(async () => saveCopy.click());

    expect(document.body.textContent).toContain(CURRENCY_REQUIRED);
    expect(document.body.textContent).not.toContain('Could not save');
  });
});
