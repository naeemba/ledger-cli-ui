import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import RecurringPostingLine from './RecurringPostingLine';

vi.mock('@/components/Combobox', () => ({ default: () => null }));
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
