import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import NomarketToggle from './NomarketToggle';

const render = (nomarket: boolean) =>
  renderToStaticMarkup(
    <NomarketToggle
      row={{ file: 'price-db.ledger', symbol: 'AU$', nomarket }}
      onChanged={() => {}}
    />
  );

describe('NomarketToggle', () => {
  it('shows the block’s nomarket flag as a labelled checkbox', () => {
    expect(render(true)).toMatch(/<input[^>]*checked=""/);
    expect(render(false)).not.toContain('checked');
    expect(render(true)).toContain('No market');
  });
});
