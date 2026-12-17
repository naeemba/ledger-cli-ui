// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import TemplatePicker from './TemplatePicker';
import type { Template } from '@/db/schema/template';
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
      <TemplatePicker
        templates={[{ id: 1, name: 'Rent' } as unknown as Template]}
      />
    );
    expect(
      screen.getByRole('combobox', { name: 'Start from template…' })
    ).toBeTruthy();
  });
});
