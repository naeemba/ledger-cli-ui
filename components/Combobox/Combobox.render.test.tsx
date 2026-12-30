// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Combobox from './Combobox';
import { POPOVER_CONTENT_SLOT } from '@/components/ui/popover';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { openCombobox } from '@/lib/test-utils/typeIntoCombobox';
import { screen } from '@testing-library/dom';

const screenSize = vi.hoisted(() => ({ isMobile: false }));
vi.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => screenSize.isMobile,
}));

afterEach(() => {
  screenSize.isMobile = false;
});

describe('Combobox on a phone, read by a screen reader', () => {
  it('names the dialog and its search box after the aria-label', async () => {
    screenSize.isMobile = true;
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

describe('Combobox, opened on a desktop', () => {
  // Taller than the room beside its trigger, the popup runs off the top of the
  // screen with the highlighted first option in it, and a click there closes
  // the picker with nothing picked. happy-dom has no layout to click in, so
  // this looks for the cap itself, wherever in the popup it sits.
  it('keeps a long list within the room the screen has for it', async () => {
    await renderInDom(
      <Combobox
        aria-label="Account"
        value=""
        onChange={() => {}}
        options={Array.from(
          { length: 40 },
          (_, index) => `Assets:Account${index}`
        )}
      />
    );
    await act(async () =>
      screen.getByRole('combobox', { name: 'Account' }).click()
    );
    const popup = document.querySelector(
      `[data-slot="${POPOVER_CONTENT_SLOT}"]`
    )!;
    const classes = [popup, ...popup.querySelectorAll('*')].map(
      (element) => element.getAttribute('class') ?? ''
    );
    expect(classes.join(' ')).toMatch(/max-h-\S*--available-height/);
  });
});
