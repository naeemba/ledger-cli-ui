import { renderToStaticMarkup } from 'react-dom/server';
import { renderToReadableStream } from 'react-dom/server.edge';
import { describe, expect, it } from 'vitest';
import LedgerAmount from './LedgerAmount';
import DecimalMarkProvider from '@/components/DecimalMark';

const html = (node: React.ReactNode): string => renderToStaticMarkup(node);

describe('LedgerAmount', () => {
  it('renders an em-dash placeholder for empty input', () => {
    expect(html(<LedgerAmount amount="" withUnit />)).toContain('—');
    expect(html(<LedgerAmount amount={null} withUnit />)).toContain('—');
    expect(html(<LedgerAmount amount={undefined} withUnit />)).toContain('—');
  });

  it('formats a positive unit-less amount with the positive color class', () => {
    const out = html(<LedgerAmount amount="42" withUnit />);
    expect(out).toContain('42');
    expect(out).toContain('text-positive');
    expect(out).not.toContain('text-negative');
  });

  it('formats a negative unit-less amount with the negative color class and parens', () => {
    const out = html(<LedgerAmount amount="-42" withUnit />);
    expect(out).toContain('text-negative');
    expect(out).toMatch(/\(42\)/);
  });

  it('groups positive amounts with comma thousands separators', () => {
    const out = html(<LedgerAmount amount="1997.5" withUnit />);
    expect(out).toContain('text-positive');
    expect(out).toMatch(/1,997\.5/);
  });

  it('preserves the original decimal precision on both signs', () => {
    expect(html(<LedgerAmount amount="20000.0" withUnit />)).toMatch(
      /20,000\.0/
    );
    expect(html(<LedgerAmount amount="-20000.0" withUnit />)).toMatch(
      /\(20,000\.0\)/
    );
  });

  it('renders unit prefix when withUnit is true and stdout has a unit', () => {
    const out = html(<LedgerAmount amount="USD 100" withUnit />);
    expect(out).toContain('USD');
    expect(out).toContain('100');
  });

  it('omits unit prefix when withUnit is false', () => {
    const out = html(<LedgerAmount amount="USD 100" withUnit={false} />);
    expect(out).not.toContain('USD');
    expect(out).toContain('100');
  });

  it('formats a negative amount with comma thousands', () => {
    const out = html(<LedgerAmount amount="USD -1234567.89" withUnit />);
    expect(out).toContain('text-negative');
    expect(out).toMatch(/1,234,567\.89/);
  });

  it('renders the number for a suffix commodity when withUnit is false (Kirt rows regression)', () => {
    const out = html(
      <LedgerAmount amount="71,214.5302 Kirt" withUnit={false} />
    );
    expect(out).toMatch(/71,214\.5302/);
    expect(out).not.toContain('Kirt');
  });

  it('renders both unit and number for a suffix commodity when withUnit is true', () => {
    const out = html(<LedgerAmount amount="71,214.5302 Kirt" withUnit />);
    expect(out).toContain('Kirt');
    expect(out).toMatch(/71,214\.5302/);
  });

  it("shows an amount in the journal's own marks once the mark arrives", async () => {
    const stream = await renderToReadableStream(
      <DecimalMarkProvider mark={Promise.resolve(',')}>
        <LedgerAmount amount="-87,75 USD" withUnit />
        <LedgerAmount amount="20000 KIRT" withUnit />
      </DecimalMarkProvider>
    );
    await stream.allReady;
    const markup = (await new Response(stream).text()).replaceAll(
      '<!-- -->',
      ''
    );
    expect(markup).toContain('USD\u00a0(87,75)');
    expect(markup).toContain('text-negative');
    expect(markup).toContain('KIRT\u00a020.000');
  });
});
