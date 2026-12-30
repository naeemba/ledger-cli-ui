// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import RecurringPostingLine from './RecurringPostingLine';
import DecimalMarkProvider from '@/components/DecimalMark';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

vi.mock('@/components/CommodityCombobox', () => ({ default: () => null }));

describe('RecurringPostingLine', () => {
  it("shows the server's refusal of the line's amount under it", () => {
    const line = (error?: string) =>
      renderToStaticMarkup(
        <RecurringPostingLine
          index={2}
          posting={{ account: 'Assets:Cash', amount: '1000', currency: 'USD' }}
          accounts={[]}
          accountPlaceholder=""
          error={error}
          onChange={() => {}}
        />
      );
    expect(line('Part is larger than the bill (900).')).toContain(
      '<p role="alert" class="text-destructive text-xs">Part is larger than the bill (900).</p>'
    );
    expect(line()).not.toContain('role="alert"');
  });
});

describe('RecurringPostingLine, read by a screen reader', () => {
  it('describes an amount with a decimal comma by the reason under the line', async () => {
    await renderInDom(
      <DecimalMarkProvider mark=",">
        <RecurringPostingLine
          index={0}
          posting={{ account: '', amount: '12,50', currency: 'USD' }}
          accounts={[]}
          accountPlaceholder=""
          onChange={() => {}}
        />
      </DecimalMarkProvider>
    );
    const id = screen
      .getByRole('textbox', { name: 'Amount' })
      .getAttribute('aria-describedby');
    expect(document.getElementById(id!)?.textContent).toContain(
      'decimals with a comma'
    );
  });

  it('names the account picker and amount on a line past the first, which shows no label', async () => {
    await renderInDom(
      <RecurringPostingLine
        index={1}
        posting={{ account: '', amount: '', currency: 'USD' }}
        accounts={[]}
        accountPlaceholder=""
        onChange={() => {}}
      />
    );
    expect(screen.getByRole('combobox', { name: 'Account' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Amount' })).toBeTruthy();
  });
});
