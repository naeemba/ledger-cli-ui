import { renderToReadableStream } from 'react-dom/server.edge';
import { describe, expect, it } from 'vitest';
import LedgerAmount from './LedgerAmount';
import DecimalMarkProvider from '@/components/DecimalMark';

describe('LedgerAmount', () => {
  it("shows an amount in the journal's own marks once the mark arrives", async () => {
    const stream = await renderToReadableStream(
      <DecimalMarkProvider mark={Promise.resolve(',')}>
        <LedgerAmount amount="-87,75 USD" withUnit />
        <LedgerAmount amount="20000 KIRT" withUnit />
      </DecimalMarkProvider>
    );
    await stream.allReady;
    const html = (await new Response(stream).text()).replaceAll('<!-- -->', '');
    expect(html).toContain('USD\u00a0(87,75)');
    expect(html).toContain('text-negative');
    expect(html).toContain('KIRT\u00a020.000');
  });
});
