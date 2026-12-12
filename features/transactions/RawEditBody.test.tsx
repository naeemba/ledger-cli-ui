import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RawEditBody } from './RawEditBody';
import { saveDialogDraft } from './saveDialogDraft';
import { CURRENCY_REQUIRED } from '@/lib/transactions/schema';

// A static render cannot click or re-render, so state lives here across
// renders, Save's handler is caught off the button, and a transition runs at
// once with its promise kept to await.
const page = vi.hoisted(() => ({
  state: [] as unknown[],
  nextSlot: 0,
  clickSave: undefined as (() => void) | undefined,
  transition: undefined as Promise<void> | undefined,
}));
beforeEach(() => {
  page.state = [];
  page.clickSave = undefined;
  page.transition = undefined;
});

vi.mock('react', async (importOriginal) => {
  const react = await importOriginal<typeof import('react')>();
  return {
    ...react,
    useState: (initial: unknown) => {
      const slot = page.nextSlot++;
      if (!(slot in page.state))
        page.state[slot] = typeof initial === 'function' ? initial() : initial;
      return [
        page.state[slot],
        (value: unknown) => {
          page.state[slot] = value;
        },
      ];
    },
    useTransition: () => [
      false,
      (run: () => Promise<void>) => {
        page.transition = run();
      },
    ],
  };
});
vi.mock('@/components/ui/button', () => ({
  Button: ({
    onClick,
    children,
  }: {
    onClick: () => void;
    children: React.ReactNode;
  }) => {
    if (children === 'Save copy') page.clickSave = onClick;
    return <button>{children}</button>;
  },
}));
// The dialog portals its content, which a static render leaves out.
vi.mock('@/components/ui/dialog', () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  );
  return {
    DialogContent: Pass,
    DialogFooter: Pass,
    DialogHeader: Pass,
    DialogTitle: Pass,
  };
});
vi.mock('./entry/RawLens', () => ({ RawLens: () => null }));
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
};

const render = () => {
  page.nextSlot = 0;
  return renderToStaticMarkup(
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
  );
};

describe('RawEditBody', () => {
  it("shows the server's reason when a Duplicate is refused for a missing currency", async () => {
    expect(render()).not.toContain('Currency is required');
    page.clickSave!();
    await page.transition;

    const out = render();
    expect(out).toContain('Currency is required');
    expect(out).not.toContain('Could not save');
  });
});
