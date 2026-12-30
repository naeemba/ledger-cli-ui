// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { useRecurringDraft } from './useRecurringDraft';
import DecimalMarkProvider from '@/components/DecimalMark';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { fireEvent } from '@testing-library/dom';

const Form = ({ amounts }: { amounts: [string, string] }) => {
  const { saveError, onSubmit } = useRecurringDraft(
    { unit: 'month', count: '1', anchor: '2026-01-05' },
    '',
    [
      { account: 'Expenses:Rent', amount: amounts[0], currency: 'USD' },
      { account: 'Assets:Bank', amount: amounts[1], currency: 'USD' },
    ]
  );
  return <form onSubmit={onSubmit}>{saveError ?? 'saved'}</form>;
};

const save = async (amounts: [string, string]) => {
  await renderInDom(
    <DecimalMarkProvider mark=",">
      <Form amounts={amounts} />
    </DecimalMarkProvider>
  );
  const form = document.querySelector('form')!;
  form.addEventListener('submit', (event) => event.preventDefault());
  await act(async () => void fireEvent.submit(form));
  return form.textContent;
};

describe('useRecurringDraft in a journal with a decimal comma', () => {
  it('says why an amount with decimals cannot be saved', async () => {
    expect(await save(['12,50', ''])).toContain('decimals with a comma');
  });

  it('ignores the amount left on the worked-out second line', async () => {
    expect(await save(['12', '12,50'])).toBe('saved');
  });
});
