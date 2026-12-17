// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import MonthlyCheckView from './MonthlyCheckView';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

describe('MonthlyCheckView, read by a screen reader', () => {
  it("names the new place's commodity picker after its label", async () => {
    await renderInDom(
      <MonthlyCheckView
        balances={[]}
        accounts={['Assets:Checking']}
        feeAccount=""
        unexplainedAccount=""
      />
    );
    expect(screen.getByRole('combobox', { name: 'Commodity' })).toBeTruthy();
  });
});
