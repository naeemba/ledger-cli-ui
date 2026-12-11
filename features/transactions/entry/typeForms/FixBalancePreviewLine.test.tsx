import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { FixBalancePreviewLine } from './FixBalancePreviewLine';

vi.mock('../actions/getFixBalancePreview', () => ({
  getFixBalancePreview: vi.fn(),
}));

const html = (account: string) =>
  renderToStaticMarkup(
    <FixBalancePreviewLine
      account={account}
      targetAmount="100"
      targetCurrency="USD"
    />
  );

describe('FixBalancePreviewLine', () => {
  it('asks for an account before there is one', () => {
    expect(html('  ')).toContain('Enter an account');
  });

  it('says it is reading once there is an account', () => {
    expect(html('Assets:Cash')).toContain('Reading the balance');
  });
});
