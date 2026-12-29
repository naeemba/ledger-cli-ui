// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import Combobox from './Combobox';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { openCombobox } from '@/lib/test-utils/typeIntoCombobox';
import { screen } from '@testing-library/dom';

vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => true }));

describe('Combobox on a phone, read by a screen reader', () => {
  it('names the dialog and its search box after the aria-label', async () => {
    await renderInDom(
      <Combobox
        aria-label="Account"
        value=""
        onChange={() => {}}
        options={['Assets:Bank']}
      />
    );
    await openCombobox(screen.getByRole('combobox', { name: 'Account' }));
    expect(
      screen.getByRole('combobox', { name: 'Search Account' })
    ).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Search Account' })).toBeTruthy();
  });
});
