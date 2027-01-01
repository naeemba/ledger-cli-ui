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
        unbookable: null,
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

  it('warns of the gap when 0.906 BTC is typed for a booked 0.91 BTC', async () => {
    vi.mocked(getFixBalancePreview)
      .mockReset()
      .mockResolvedValue({
        before: ['BTC 0.91'],
        adjustment: 'BTC -0.004',
        children: null,
        unbookable: {
          account: 'Assets:Wallet',
          quantity: '-0.004',
          commodity: 'BTC',
        },
      });
    await renderInDom(
      <FixBalancePreviewLine
        account="Assets:Wallet"
        targetAmount="0.906"
        targetCurrency="BTC"
        date="2026-01-03"
      />
    );
    await act(() =>
      vi.waitFor(() => expect(getFixBalancePreview).toHaveBeenCalled())
    );
    const warning = screen.getByRole('alert').textContent;
    expect(warning).toContain('BTC -0.004');
    expect(warning).toMatch(/raise the decimals of BTC/i);
    expect(screen.queryByText(/Implied adjustment/)).toBeNull();
  });
});
