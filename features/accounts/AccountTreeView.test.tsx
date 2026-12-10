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
      {
        account: 'Expenses',
        amount: '29.28 $',
        otherAmounts: ['367.82 AU$'],
        inBaseCurrency: false,
      },
    ]);
    expect(out).toContain('29.28');
    expect(out).toContain('AU$');
    expect(out).toContain('367.82');
    expect(out).toContain('no price to convert all of it');
  });

  it('says nothing more for a total ledger converted whole', () => {
    expect(
      html([{ account: 'Expenses', amount: '271.22 $', inBaseCurrency: true }])
    ).not.toContain('no price');
  });

  it('says a lone commodity ledger had no price for is not converted', () => {
    expect(
      html([
        { account: 'Assets:Cash', amount: '300 AU$', inBaseCurrency: false },
      ])
    ).toContain('no price to convert all of it');
  });
});
