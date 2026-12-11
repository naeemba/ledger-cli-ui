import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import CommoditiesView from './CommoditiesView';
import { parseCommodityBlocks } from '@/lib/commodities/blocks';
import {
  parseUsedDecimals,
  USED_DECIMALS_ARGS,
} from '@/lib/commodities/usedDecimals';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));

const DEFINITIONS = `commodity BTC
\tformat BTC 1,000.00
\tnomarket
`;

const render = async (definitions: string, file = 'definitions.ledger') => {
  const journal = `${definitions}
2024/02/21 network fee
    Expenses:Fees              0.00003744 BTC
    Assets:Crypto:Wallet1
`;
  const usedDecimals = await withLedgerJournal(journal, async (run) =>
    parseUsedDecimals(await run(USED_DECIMALS_ARGS))
  );
  const rows = parseCommodityBlocks(definitions).map((block) => ({
    ...block,
    file,
    editable: file === 'definitions.ledger',
  }));
  return renderToStaticMarkup(
    <CommoditiesView
      rows={rows}
      observedSymbols={['BTC']}
      usedDecimals={usedDecimals}
      cryptoSymbols={[]}
    />
  );
};

describe('CommoditiesView precision warning', () => {
  it('warns about BTC at 2 decimals when a posting uses 8, and offers the raise', async () => {
    const html = await render(DEFINITIONS);
    expect(html).toContain(
      'BTC shows 2 decimals, but your journal uses up to 8.'
    );
    expect(html).toContain('>Raise to 8</button>');
  });

  it('offers the raise on a row declared outside definitions.ledger', async () => {
    const html = await render(DEFINITIONS, 'price-db.ledger');
    expect(html).toContain('defined in price-db.ledger');
    expect(html).toContain('>Raise to 8</button>');
  });

  it('offers the nomarket toggle only on a row declared outside definitions.ledger', async () => {
    expect(await render(DEFINITIONS, 'price-db.ledger')).toContain('No market');
    expect(await render(DEFINITIONS)).not.toContain('No market');
  });

  it('warns without the raise when the block has two format lines', async () => {
    const html = await render(
      DEFINITIONS.replace('\tnomarket', '\tformat BTC 1,000.00\n\tnomarket')
    );
    expect(html).toContain('your journal uses up to 8');
    expect(html).not.toContain('Raise to');
  });

  it('stays quiet once BTC shows 8 decimals', async () => {
    const html = await render(
      DEFINITIONS.replace('1,000.00', '1,000.00000000')
    );
    expect(html).not.toContain('your journal uses up to');
  });
});
