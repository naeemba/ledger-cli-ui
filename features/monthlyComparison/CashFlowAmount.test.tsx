import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import CashFlowAmount from './CashFlowAmount';

const render = (element: React.ReactElement) =>
  renderToStaticMarkup(element).replace(/<[^>]+>/g, '|');

describe('CashFlowAmount', () => {
  it('shows every commodity of a figure ledger could not convert, with its unit and a note', () => {
    const out = render(
      <CashFlowAmount
        figure={{
          lines: ['3 AAA', '1200 KIRT'],
          value: null,
          inBaseCurrency: false,
        }}
        tone="text-negative"
      />
    );
    expect(out).toContain('AAA 3');
    expect(out).toContain('KIRT 1,200');
    expect(out).toContain('no price to convert all of it');
  });

  it('drops the unit of a converted figure, unless asked for it', () => {
    const figure = { lines: ['1200 KIRT'], value: 1200, inBaseCurrency: true };
    const out = render(<CashFlowAmount figure={figure} tone="text-positive" />);
    expect(out).toContain('1,200');
    expect(out).not.toContain('KIRT');
    expect(
      render(<CashFlowAmount figure={figure} tone="text-positive" withUnit />)
    ).toContain('KIRT 1,200');
  });

  it('shows a dash for a side with no posting', () => {
    expect(
      render(
        <CashFlowAmount
          figure={{ lines: [], value: 0, inBaseCurrency: true }}
          tone="text-positive"
        />
      )
    ).toContain('—');
  });
});
