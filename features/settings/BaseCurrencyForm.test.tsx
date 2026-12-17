// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import BaseCurrencyForm from './BaseCurrencyForm';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

describe('BaseCurrencyForm, read by a screen reader', () => {
  it('names the picker after its label', async () => {
    await renderInDom(<BaseCurrencyForm initial="USD" options={['USD']} />);
    expect(
      screen.getByRole('combobox', { name: 'Default currency' })
    ).toBeTruthy();
  });
});
