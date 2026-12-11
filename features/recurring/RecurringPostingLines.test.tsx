import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import RecurringPostingLines from './RecurringPostingLines';

// The error each line is handed, by its place in the form.
const { lineErrors } = vi.hoisted(() => ({
  lineErrors: [] as (string | undefined)[],
}));
vi.mock('./RecurringPostingLine', () => ({
  default: ({ index, error }: { index: number; error?: string }) => {
    lineErrors[index] = error;
    return null;
  },
}));

const row = (account: string, amount = '', currency = 'KIRT') => ({
  account,
  amount,
  currency,
});

describe('RecurringPostingLines', () => {
  it("shows the server's refusal of a part under the line it was typed on, past a blank line", () => {
    lineErrors.length = 0;
    // Saved as [Rent, Bank, Wallet]: the server names the wallet's part by
    // its saved place, 2, and the form has it on its fourth line.
    const markup = renderToStaticMarkup(
      <RecurringPostingLines
        postings={[
          row('Expenses:Rent', '900'),
          row('Assets:Bank'),
          row(''),
          row('Assets:Wallet', '1000'),
        ]}
        onChange={() => {}}
        baseCurrency="KIRT"
        accounts={[]}
        accountPlaceholder={() => ''}
        isAmountDerived={(index) => index === 1}
        hint=""
        fieldErrors={{
          'postings.2.amount': 'Part is larger than the bill (900).',
          'schedule': 'Pick a schedule.',
        }}
      />
    );
    expect(lineErrors).toEqual([
      undefined,
      undefined,
      undefined,
      'Part is larger than the bill (900).',
    ]);
    expect(markup).toContain('schedule: Pick a schedule.');
    expect(markup).not.toContain('postings.2.amount');
  });
});
