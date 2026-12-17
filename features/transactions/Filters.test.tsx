// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import Filters from './Filters';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
}));

describe('Filters, read by a screen reader', () => {
  it('names the account and payee pickers after their labels', async () => {
    await renderInDom(
      <Filters
        payees={['Whole Foods']}
        accounts={['Assets:Checking']}
        existingViewNames={[]}
      />
    );
    for (const name of ['Account', 'Payee'])
      expect(screen.getByRole('combobox', { name })).toBeTruthy();
  });

  it('names the search box after its label', async () => {
    await renderInDom(
      <Filters payees={[]} accounts={[]} existingViewNames={[]} />
    );
    expect(screen.getByRole('textbox', { name: 'Search' })).toBeTruthy();
  });
});
