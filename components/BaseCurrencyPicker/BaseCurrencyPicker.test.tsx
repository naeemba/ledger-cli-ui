// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import BaseCurrencyPicker from './BaseCurrencyPicker';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

describe('BaseCurrencyPicker, read by a screen reader', () => {
  it('names the header picker, which shows no label', async () => {
    await renderInDom(
      <BaseCurrencyPicker
        current="USD"
        available={['USD']}
        savedDefault="USD"
      />
    );
    expect(
      screen.getByRole('combobox', { name: 'Base currency' })
    ).toBeTruthy();
  });
});
