// @vitest-environment happy-dom
import { act, useState } from 'react';
import { describe, expect, it } from 'vitest';
import AmountInput from './AmountInput';
import DecimalMarkProvider from '@/components/DecimalMark';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { transactionDraftSchema } from '@/lib/transactions/schema';
import type { DecimalMark } from '@/utils/amountParts';

const typeKeys = async (mark: DecimalMark, text: string) => {
  let emitted = '';
  const Harness = () => {
    const [value, setValue] = useState('');
    emitted = value;
    return (
      <AmountInput aria-label="Amount" value={value} onChange={setValue} />
    );
  };
  await renderInDom(
    <DecimalMarkProvider mark={mark}>
      <Harness />
    </DecimalMarkProvider>
  );
  const input = document.querySelector('input')!;
  const setNative = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value'
  )!.set!;
  for (const key of text) {
    await act(async () => {
      setNative.call(input, input.value + key);
      input.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          data: key,
          inputType: 'insertText',
        })
      );
    });
  }
  return { emitted, input };
};

const describedText = (input: Element): string =>
  (input.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent)
    .join(' ');

const isSavable = (amount: string) =>
  transactionDraftSchema.safeParse({
    date: '2026-12-01',
    payee: 'Lunch',
    postings: [
      { account: 'Expenses:Food', amount, currency: 'USD' },
      { account: 'Assets:Bank', amount: '', currency: '' },
    ],
  }).success;

describe('AmountInput', () => {
  it('keeps a typed 1,234 as text a save refuses in a comma journal', async () => {
    const { emitted, input } = await typeKeys(',', '1,234');
    expect(emitted).toBe('1,234');
    expect(isSavable(emitted)).toBe(false);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(describedText(input)).toContain('decimals with a comma');
  });

  it("adds the reason to the field's own description, or points at the form's", async () => {
    await renderInDom(
      <DecimalMarkProvider mark=",">
        <span id="hint">Anna owes you</span>
        <AmountInput
          aria-label="Amount"
          aria-describedby="hint"
          value="12.50"
          onChange={() => {}}
        />
        <span id="reason">Shown by the form</span>
        <AmountInput
          aria-label="Other"
          refusalId="reason"
          value="12,50"
          onChange={() => {}}
        />
      </DecimalMarkProvider>
    );
    const [first, second] = document.querySelectorAll('input');
    expect(describedText(first)).toMatch(/^Anna owes you This journal writes/);
    expect(describedText(second)).toBe('Shown by the form');
    expect(document.querySelectorAll('[role=status]')).toHaveLength(1);
  });

  it('takes a whole number in a comma journal, without a grouping comma', async () => {
    const { emitted, input } = await typeKeys(',', '1234');
    expect(emitted).toBe('1234');
    expect(input.value).toBe('1234');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
  });

  it.each([
    ['7,025', '7025', '7,025'],
    ['87701.406', '87701.406', '87,701.406'],
  ])(
    'still groups %s by thousands in a point journal',
    async (typed, raw, shown) => {
      const { emitted, input } = await typeKeys('.', typed);
      expect(emitted).toBe(raw);
      expect(input.value).toBe(shown);
      expect(isSavable(emitted)).toBe(true);
    }
  );
});
