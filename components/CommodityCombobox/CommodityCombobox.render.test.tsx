// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import CommodityCombobox from './CommodityCombobox';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { openCombobox } from '@/lib/test-utils/typeIntoCombobox';
import { screen } from '@testing-library/dom';

vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => true }));

// Opening the picker searches at once.
vi.mock('@/features/currencies/actions', () => ({
  loadCommodityContextAction: vi.fn(),
  searchCommoditiesAction: vi.fn().mockResolvedValue([]),
}));

describe('CommodityCombobox on a phone, read by a screen reader', () => {
  it('names the dialog and its search box after the visible label', async () => {
    await renderInDom(
      <>
        <label htmlFor="commodity">Commodity</label>
        <CommodityCombobox id="commodity" value="" onSelect={() => {}} />
      </>
    );
    await openCombobox(screen.getByRole('combobox', { name: 'Commodity' }));
    expect(
      screen.getByRole('combobox', { name: 'Search Commodity' })
    ).toBeTruthy();
    expect(
      screen.getByRole('dialog', { name: 'Search Commodity' })
    ).toBeTruthy();
  });
});
