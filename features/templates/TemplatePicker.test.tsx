// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import TemplatePicker from './TemplatePicker';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
}));

describe('TemplatePicker, read by a screen reader', () => {
  it('names the picker after its label', async () => {
    await renderInDom(
      <TemplatePicker templates={[{ id: 'template-1', name: 'Rent' }]} />
    );
    expect(
      screen.getByRole('combobox', { name: 'Start from template…' })
    ).toBeTruthy();
  });
});
