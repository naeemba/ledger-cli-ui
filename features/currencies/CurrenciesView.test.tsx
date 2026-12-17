// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import CurrenciesView from './CurrenciesView';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

describe('CurrenciesView, read by a screen reader', () => {
  it("names each row's mapping picker after the row's symbol", async () => {
    await renderInDom(
      <CurrenciesView
        rows={[
          {
            symbol: 'KIRT',
            name: 'KIRT',
            kind: 'crypto',
            providerId: null,
            source: 'user',
            inUse: true,
          },
        ]}
      />
    );
    expect(
      screen.getByRole('combobox', { name: 'KIRT mapped to' })
    ).toBeTruthy();
  });
});
