import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import AccountTreeView from './AccountTreeView';
import { buildAccountTree } from './accountTree';

const html = (rows: Parameters<typeof buildAccountTree>[0]): string =>
  renderToStaticMarkup(
    <AccountTreeView nodes={buildAccountTree(rows)} forceOpen />
  );

describe('AccountTreeView', () => {
  it('shows every currency of a total and says it is not all converted', () => {
    const out = html([
      { account: 'Expenses', amount: '29.28 $', otherAmounts: ['367.82 AU$'] },
    ]);
    expect(out).toContain('29.28');
    expect(out).toContain('AU$');
    expect(out).toContain('367.82');
    expect(out).toContain('no price to convert all of it');
  });

  it('says nothing more for a total ledger converted whole', () => {
    expect(html([{ account: 'Expenses', amount: '271.22 $' }])).not.toContain(
      'no price'
    );
  });
});
