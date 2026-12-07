import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PricesView } from './PricesView';

vi.mock('@/features/prices/actions', () => ({
  addManualPricesAction: vi.fn(),
  deleteManualPriceAction: vi.fn(),
}));
vi.mock('@/features/currencies/actions', () => ({
  upsertMappingAction: vi.fn(),
  loadCommodityContextAction: vi.fn(),
  searchCommoditiesAction: vi.fn(),
}));

const decode = (text: string) =>
  text.replaceAll('&quot;', '"').replaceAll('&amp;', '&');

describe('PricesView manual entry', () => {
  it('shows no commodity in the box until one is in the form state', () => {
    const out = renderToStaticMarkup(
      <PricesView
        prices={[]}
        commodities={['KIRT', 'USD']}
        baseCurrency="USD"
      />
    );

    const draft = JSON.parse(
      decode(out.match(/name="draft" value="([^"]*)"/)![1]!)
    );
    expect(draft.rows).toEqual([]);

    // The commodity trigger is the second combobox; the quote currency is first.
    const triggers = [
      ...out.matchAll(/role="combobox"[^>]*>.*?<span[^>]*>([^<]*)<\/span>/g),
    ].map((m) => m[1]);
    expect(triggers[1]).toBe('Search commodities…');
  });
});
