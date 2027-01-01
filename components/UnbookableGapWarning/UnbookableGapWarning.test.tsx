import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import UnbookableGapWarning from './UnbookableGapWarning';

describe('UnbookableGapWarning', () => {
  it('names the gap a save leaves out and how to book it', () => {
    const html = renderToStaticMarkup(
      <UnbookableGapWarning
        gap={{ account: 'Assets:Wallet', quantity: '-0.004', commodity: 'BTC' }}
      />
    );
    expect(html).toContain('Assets:Wallet is off by BTC -0.004.');
    expect(html).toContain('a save leaves it out');
    expect(html).toContain('Raise the decimals of BTC on the Currencies page');
  });
});
