import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import NetWorthClose from './NetWorthClose';
import type { NetWorthRow } from '@/lib/netWorth/parse';

const html = (row: NetWorthRow | undefined): string =>
  renderToStaticMarkup(<NetWorthClose row={row} />);

describe('NetWorthClose', () => {
  it('shows a dash and no note with no row', () => {
    const out = html(undefined);
    expect(out).toContain('—');
    expect(out).not.toContain('no price');
  });

  it('adds no note to a converted close of zero', () => {
    expect(html({ date: '2026/11/01', value: 0, amount: '0' })).not.toContain(
      'no price'
    );
  });

  it('shows every amount and the note for an unconverted close', () => {
    const out = html({
      date: '2026/11/01',
      value: null,
      amount: '3 AAA\n302000 KIRT',
    });
    expect(out).toMatch(/AAA\s3/);
    expect(out).toMatch(/KIRT\s302,000/);
    expect(out).toContain('no price');
  });
});
