import { describe, expect, it } from 'vitest';
import { transactionRowToView } from './rowView';
import type { TransactionRow } from '@/lib/transactions/model';

const row: TransactionRow = {
  uid: 'u1',
  file: 'main.ledger',
  startLine: 1,
  date: '2026-01-15',
  payee: 'Coffee Shop',
  status: 'cleared',
  note: '',
  fingerprint: 'fp',
  postings: [
    { account: 'Expenses:Coffee', amount: '5.00', currency: 'USD' },
    { account: 'Assets:Checking', amount: '-5.00', currency: 'USD' },
  ],
  amount: '0.00003744 BTC',
};

describe('transactionRowToView', () => {
  it('maps core fields, accounts summary, amount, uid, and a template draft', () => {
    const view = transactionRowToView(row);
    expect(view.date).toBe('2026-01-15');
    expect(view.payee).toBe('Coffee Shop');
    expect(view.status).toBe('cleared');
    expect(view.uid).toBe('u1');
    expect(view.accountsSummary).toBe('Checking → Coffee');
    // Ledger's rendering, passed through untouched: no JS rounding or summing.
    expect(view.amount).toBe('0.00003744 BTC');
    expect(view.templateDraft).toBeDefined();
    expect(view.templateDraft?.payee).toBe('Coffee Shop');
  });

  it('shows no amount when ledger gave none', () => {
    expect(transactionRowToView({ ...row, amount: undefined }).amount).toBe('');
  });
});
