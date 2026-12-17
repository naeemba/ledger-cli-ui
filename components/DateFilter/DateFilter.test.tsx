// @vitest-environment happy-dom
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import DateFilter from './DateFilter';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const inputValues = (from?: string, to?: string) =>
  [
    ...renderToStaticMarkup(
      <DateFilter urlPattern="/x/{from}/{to}" from={from} to={to} />
    ).matchAll(/<input type="date"[^>]* value="([^"]*)"/g),
  ].map((match) => match[1]);

describe('DateFilter', () => {
  it('leaves both inputs empty when the list has no date filter', () => {
    expect(inputValues()).toEqual(['', '']);
  });

  it('shows the range the list is filtered by', () => {
    expect(inputValues('2026-03-01', '2026-03-31')).toEqual([
      '2026-03-01',
      '2026-03-31',
    ]);
  });

  it('leaves the open side empty for a one-sided filter', () => {
    expect(inputValues('2026-03-01')).toEqual(['2026-03-01', '']);
    expect(inputValues(undefined, '2026-03-31')).toEqual(['', '2026-03-31']);
  });

  it('remounts with a new range, so the inputs follow a navigation', () => {
    const keyFor = (from?: string, to?: string) =>
      (DateFilter({ urlPattern: '', from, to }) as ReactElement).key;
    expect(keyFor('2026-03-01', '2026-03-31')).not.toBe(
      keyFor('2026-04-01', '2026-04-30')
    );
    expect(keyFor('2026-03-01', '2026-03-31')).not.toBe(keyFor());
  });

  it('names both date fields after their labels', async () => {
    await renderInDom(<DateFilter urlPattern="/x/{from}/{to}" />);
    for (const name of ['From', 'To'])
      expect(screen.getByLabelText(name).getAttribute('type')).toBe('date');
  });
});
