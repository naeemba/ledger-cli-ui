// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import NotebookEntryLine from './NotebookEntryLine';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

describe('NotebookEntryLine, read by a screen reader', () => {
  it('names every picker after its label', async () => {
    await renderInDom(
      <NotebookEntryLine
        accounts={['Assets:Bank', 'Expenses:Food']}
        base="USD"
        chips={[]}
        paidFrom={{ account: '', commodity: '' }}
      />
    );
    for (const name of ['Currency', 'What for', 'Paid from'])
      expect(screen.getByRole('combobox', { name })).toBeTruthy();
  });
});
