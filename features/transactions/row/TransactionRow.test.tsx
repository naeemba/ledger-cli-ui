import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import TransactionRow from './TransactionRow';
import { transactionRowToView } from './rowView';
import type { TransactionRow as TransactionRowData } from '@/lib/transactions/model';

// RowActions pulls in next/navigation + dialogs; stub it for a pure render,
// keeping what each row hands it.
const { actionProps } = vi.hoisted(() => ({
  actionProps: [] as { payee: string; summary: React.ReactNode }[],
}));
vi.mock('../RowActions', () => ({
  default: (props: (typeof actionProps)[number]) => {
    actionProps.push(props);
    return null;
  },
}));

const row: TransactionRowData = {
  uid: 'U1',
  file: 'main.ledger',
  startLine: 1,
  date: '2026-01-02',
  payee: 'Coffee Shop',
  status: 'cleared',
  note: '',
  fingerprint: 'abc',
  postings: [
    { account: 'Expenses:Food', amount: '5.00', currency: '$' },
    { account: 'Assets:Cash', amount: '-5.00', currency: '$' },
  ],
};

const html = (view: Parameters<typeof TransactionRow>[0]['view']) =>
  renderToStaticMarkup(<TransactionRow view={view} />);

describe('TransactionRow', () => {
  it('renders the payee from transactionRowToView', () => {
    const view = transactionRowToView(row);
    const out = html(view);
    expect(out).toContain('Coffee Shop');
  });

  it('names the entry a delete confirms against by payee, date and amount', () => {
    actionProps.length = 0;
    html(transactionRowToView({ ...row, amount: '$ 5.00' }));

    expect(actionProps[0]?.payee).toBe('Coffee Shop');
    const summary = renderToStaticMarkup(<>{actionProps[0]?.summary}</>);
    expect(summary).toContain('Coffee Shop');
    expect(summary).toMatch(/2026|Jan/);
    expect(summary).toContain('5.00');
  });

  it('renders the account summary in the descriptor', () => {
    const view = transactionRowToView(row);
    const out = html(view);
    expect(out).toContain('Cash → Food');
  });

  it('renders the payee as an edit trigger button when the view has a uid', () => {
    const view = transactionRowToView(row);
    const out = html(view);
    expect(out).toContain('<button');
  });

  it('does NOT render an edit trigger button when the view has no uid', () => {
    const view = transactionRowToView({ ...row, uid: undefined });
    const out = html(view);
    expect(out).not.toContain('<button');
  });

  it('shows the "no uid" hint on the main list (templateDraft present) when there is no uid', () => {
    const view = transactionRowToView({ ...row, uid: undefined });
    const out = html(view);
    expect(out).toContain('no uid');
  });

  it('stays silent for a bare register row (no templateDraft) when there is no uid', () => {
    const view = {
      date: '2026-01-02',
      payee: 'X',
      amount: '$ 5.00',
      runningTotal: '$ 42.00',
      status: 'cleared' as const,
    };
    const out = html(view);
    expect(out).not.toContain('no uid');
  });

  it('renders a running total when present', () => {
    const view = {
      date: '2026-01-02',
      payee: 'X',
      amount: '$ 5.00',
      runningTotal: '$ 42.00',
      uid: 'U1',
      status: 'cleared' as const,
    };
    const out = html(view);
    expect(out).toContain('42');
  });

  it('renders age on both mobile and desktop when present', () => {
    const view = {
      date: '2026-01-02',
      payee: 'X',
      amount: '$ 5.00',
      age: 42,
      uid: 'U1',
      status: 'cleared' as const,
    };
    const out = html(view);
    expect(out).toContain('42d');
  });

  it('greys out a row ledger generated itself', () => {
    const view = {
      date: '2026-07-01',
      payee: 'Commodities revalued',
      amount: '$ 15.00',
      generated: true,
    };
    expect(html(view)).toContain('italic');
    expect(html({ ...view, generated: undefined })).not.toContain('italic');
  });

  it('links the account to its register when the view has an account but no accountsSummary', () => {
    const view = {
      date: '2026-01-02',
      payee: 'X',
      amount: '$ 5.00',
      account: 'Assets:Checking',
      status: 'cleared' as const,
    };
    const out = html(view);
    expect(out).toContain('/accounts/Assets');
  });
});
