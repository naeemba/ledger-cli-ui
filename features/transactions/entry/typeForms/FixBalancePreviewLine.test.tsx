// @vitest-environment happy-dom
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { getFixBalancePreview } from '../actions/getFixBalancePreview';
import { FixBalancePreviewLine } from './FixBalancePreviewLine';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

vi.mock('../actions/getFixBalancePreview', () => ({
  getFixBalancePreview: vi.fn(),
}));

const html = (account: string, date = '2026-01-03') =>
  renderToStaticMarkup(
    <FixBalancePreviewLine
      account={account}
      targetAmount="100"
      targetCurrency="USD"
      date={date}
    />
  );

describe('FixBalancePreviewLine', () => {
  it('asks for an account before there is one', () => {
    expect(html('  ')).toContain('Enter an account');
  });

  it('asks for a date when it is cleared', () => {
    expect(html('Assets:Cash', '')).toContain('Enter a date');
  });

  it('says it is reading once there is an account', () => {
    expect(html('Assets:Cash')).toContain('Reading the balance');
  });

  it.each([
    ['a new entry', undefined, 'Balance on 2026-01-03: 10.00 USD'],
    [
      'a saved entry',
      '01ARZ3NDEKTSV4RRFFQ69G5FAB',
      'Balance on 2026-01-03, without this entry: 10.00 USD',
    ],
  ])('says what the balance counts for %s', async (_, editedUid, text) => {
    vi.mocked(getFixBalancePreview)
      .mockReset()
      .mockResolvedValue({
        before: ['10.00 USD'],
        adjustment: null,
        children: null,
      });
    await renderInDom(
      <FixBalancePreviewLine
        account="Assets:Cash"
        targetAmount=""
        targetCurrency="USD"
        date="2026-01-03"
        editedUid={editedUid}
      />
    );
    await act(() =>
      vi.waitFor(() => expect(getFixBalancePreview).toHaveBeenCalled())
    );
    expect(screen.getByText(text)).toBeTruthy();
  });
});
