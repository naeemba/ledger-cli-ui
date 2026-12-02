import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import NotebookPeople from './NotebookPeople';
import type { DebtAmount } from '@/features/debts/parse';

const net = (direction: DebtAmount['direction']): DebtAmount => ({
  quantity: direction === 'owes-you' ? 1874.87 : -1874.87,
  commodity: 'USD',
  amount: 'USD 1,874.87',
  direction,
});

// The span holding the amount itself, with its classes.
const amountSpan = (direction: DebtAmount['direction']): string => {
  const html = renderToStaticMarkup(
    <NotebookPeople people={{ net: net(direction), lines: [] }} />
  );
  const match = html.match(/<span class="([^"]*)">USD 1,874.87<\/span>/);
  if (!match) throw new Error(`no amount span in ${html}`);
  return match[1];
};

describe('NotebookPeople', () => {
  it('shows the amount in red when you owe', () => {
    const classes = amountSpan('you-owe');
    expect(classes).toContain('text-negative');
    expect(classes).not.toContain('text-positive');
  });

  it('shows the amount in green when you are owed', () => {
    const classes = amountSpan('owes-you');
    expect(classes).toContain('text-positive');
    expect(classes).not.toContain('text-negative');
  });
});
