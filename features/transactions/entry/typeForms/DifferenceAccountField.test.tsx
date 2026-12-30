// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { DifferenceAccountField } from './DifferenceAccountField';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { typeIntoCombobox } from '@/lib/test-utils/typeIntoCombobox';
import { screen } from '@testing-library/dom';

describe('DifferenceAccountField', () => {
  it('offers Equity:Adjustments when the journal does not have it yet', async () => {
    await renderInDom(
      <DifferenceAccountField
        accounts={['Assets:Checking', 'Expenses:Fees']}
        value="Expenses:Fees"
        onChange={vi.fn()}
      />
    );
    const rows = await typeIntoCombobox(
      screen.getByRole('combobox', { name: 'Difference goes to' }),
      'Adjustments'
    );
    expect(rows.map((row) => row.textContent)).toContain('Equity:Adjustments');
  });
});
