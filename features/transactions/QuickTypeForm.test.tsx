// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { QuickTypeForm } from './QuickTypeForm';
import { QUICK_ENTRY_SPECS } from './quickEntrySpecs';
import { Dialog } from '@/components/ui/dialog';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

describe('QuickTypeForm, read by a screen reader', () => {
  it('names the date field after its label', async () => {
    await renderInDom(
      <Dialog open>
        <QuickTypeForm
          spec={QUICK_ENTRY_SPECS[0]}
          accounts={[]}
          defaultCurrency="USD"
          onSave={vi.fn()}
          onDone={vi.fn()}
        />
      </Dialog>
    );
    expect(screen.getByLabelText('Date').getAttribute('type')).toBe('date');
  });
});
