// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import BudgetsView from './BudgetsView';
import BudgetsWidget from './BudgetsWidget';
import type { BudgetReport } from './report';
import { loadJulyBudgetReport } from '@/lib/test-utils/julyBudgetReport';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

const runLedger = vi.hoisted(() => vi.fn());
vi.mock('@/utils/runLedger', () => ({ default: runLedger }));
vi.mock('./actions/createBudget', () => ({ createBudgetAction: vi.fn() }));
vi.mock('./actions/deleteBudget', () => ({ deleteBudgetAction: vi.fn() }));

/**
 * EUR and GBP have no price: all of Food and part of Rent and Fun is spent in
 * EUR, Travel is budgeted in GBP and spent in GBP and EUR, and Gifts is
 * budgeted in EUR and spent in USD. Fun has no budget.
 */
const SPENT_THIS_MONTH = `2026/07/02 Shopping
    Expenses:Food     EUR 5.00
    Expenses:Rent     USD 10.00
    Expenses:Rent     EUR 3.00
    Expenses:Taxi     USD 5.00
    Expenses:Travel   GBP 10.00
    Expenses:Travel   EUR 6.00
    Expenses:Gifts    USD 7.00
    Expenses:Fun      USD 2.00
    Expenses:Fun      EUR 7.00
    Assets:Cash

~ Monthly
    Expenses:Food     USD 40.00
    Expenses:Rent     USD 40.00
    Expenses:Taxi     USD 40.00
    Expenses:Travel   GBP 40.00
    Expenses:Gifts    EUR 40.00
    Assets:Cash
`;

const loadReport = (journal = SPENT_THIS_MONTH) =>
  loadJulyBudgetReport(runLedger, journal);

const renderBudgetsPage = (report: BudgetReport) =>
  renderInDom(
    <BudgetsView
      report={report}
      lines={[]}
      baseCurrency="USD"
      accounts={[]}
      paidFrom={{ account: '', commodity: '' }}
    />
  );

/** The text of the table row or list item that shows `account`. */
const rowText = (account: string) =>
  screen.getByText(account).closest('tr, li')?.textContent;

/** Actual, Budgeted, Difference and YTD difference in the page's budget row. */
const amountCells = (account: string) =>
  [...screen.getByText(account).closest('tr')!.cells]
    .slice(2, 6)
    .map((cell) => cell.textContent);

/** The page's text with every table row and list item taken out. */
const textOutsideRows = () => {
  const page = document.body.cloneNode(true) as HTMLElement;
  page.querySelectorAll('tr, li').forEach((row) => row.remove());
  return page.textContent;
};

const expectBudgetRowsMarked = () => {
  expect(rowText('Expenses:Food')).toContain('EUR 5.00');
  expect(rowText('Expenses:Food')).toMatch(/no price/i);
  expect(rowText('Expenses:Rent')).toContain('USD 10.00');
  expect(rowText('Expenses:Rent')).toContain('EUR 3.00');
  expect(rowText('Expenses:Rent')).toMatch(/no price/i);
  expect(rowText('Expenses:Taxi')).toContain('USD 5.00');
  expect(rowText('Expenses:Taxi')).not.toMatch(/no price/i);
  expect(rowText('Expenses:Travel')).toContain('GBP 10.00');
  expect(rowText('Expenses:Travel')).toContain('EUR 6.00');
  expect(rowText('Expenses:Travel')).toMatch(/no price/i);
};

describe('budgets with amounts in a currency ledger has no price for', () => {
  it('leaves the spending out of the used ratio', async () => {
    const { month } = await loadReport();

    expect(month.map((row) => [row.account, row.usedRatio])).toEqual([
      ['Expenses:Food', 0],
      ['Expenses:Gifts', null],
      ['Expenses:Rent', expect.closeTo(10 / 40, 6)],
      ['Expenses:Taxi', expect.closeTo(5 / 40, 6)],
      ['Expenses:Travel', null],
    ]);
  });

  it('keeps the amounts with no price apart from the converted ones', async () => {
    const { month } = await loadReport();
    const row = (account: string) =>
      month.find((budget) => budget.account === account);

    expect(row('Expenses:Food')).toMatchObject({
      difference: 'USD -40.00',
      noPrice: { difference: ['EUR 5.00'] },
    });
    expect(row('Expenses:Rent')).toMatchObject({
      difference: 'USD -30.00',
      noPrice: { difference: ['EUR 3.00'] },
    });
    expect(row('Expenses:Gifts')).toMatchObject({
      actual: 'USD 7.00',
      budgeted: '0',
      difference: 'USD 7.00',
      noPrice: {
        actual: [],
        budgeted: ['EUR 40.00'],
        difference: ['EUR -40.00'],
      },
    });
    expect(row('Expenses:Travel')).toMatchObject({
      actual: '',
      budgeted: '',
      difference: '',
      noPrice: {
        actual: ['EUR 6.00', 'GBP 10.00'],
        budgeted: ['GBP 40.00'],
        difference: ['EUR 6.00', 'GBP -30.00'],
      },
    });
  });

  it("keeps ledger's account order when only some accounts have a price", async () => {
    const { month } = await loadReport(`~ Monthly
    Expenses:Car        EUR 5.00
    Expenses:Food       USD 40.00
    Expenses:Food:Out   EUR 5.00
    Expenses:Food-Pets  USD 40.00
    Assets:Cash

2026/07/02 Shopping
    Expenses:Food       USD 5.00
    Assets:Cash
`);

    expect(month.map((row) => row.account)).toEqual([
      'Expenses:Car',
      'Expenses:Food',
      'Expenses:Food:Out',
      'Expenses:Food-Pets',
    ]);
  });

  it('shows them unconverted on the Budgets page, marked "no price", with a note', async () => {
    await renderBudgetsPage(await loadReport());

    expectBudgetRowsMarked();
    expect(rowText('Expenses:Travel')).toContain('GBP 40.00');
    expect(rowText('Expenses:Travel')).toContain('GBP -30.00');
    expect(rowText('Expenses:Fun')).toContain('USD 2.00');
    expect(rowText('Expenses:Fun')).toContain('EUR 7.00');
    expect(rowText('Expenses:Fun')).toMatch(/no price/i);
    expect(textOutsideRows()).toMatch(/no price/i);
  });

  it('marks only the year to date when the spending was in an earlier month', async () => {
    await renderBudgetsPage(
      await loadReport(`2026/03/02 Shopping
    Expenses:Food   EUR 9.00
    Assets:Cash

2026/07/02 Shopping
    Expenses:Food   USD 5.00
    Assets:Cash

~ Monthly
    Expenses:Food   USD 40.00
    Assets:Cash
`)
    );

    const [actual, budgeted, difference, yearToDateDifference] =
      amountCells('Expenses:Food');
    expect([actual, budgeted, difference]).toEqual([
      'USD 5.00',
      'USD 40.00',
      'USD -35.00',
    ]);
    // Five months of allowance: they count from March, the first posting,
    // though the first one with a price is in July.
    expect(yearToDateDifference).toBe('USD -195.00EUR 9.00 no price');
    expect(textOutsideRows()).toMatch(/no price/i);
  });

  it('shows 0 for an amount that is zero in a budget with no price', async () => {
    await renderBudgetsPage(
      await loadReport(`2026/07/02 Trip
    Expenses:Travel   GBP 10.00
    Assets:Cash

~ Monthly
    Expenses:Car      EUR 5.00
    Expenses:Travel   GBP 10.00
    Assets:Cash
`)
    );

    expect(amountCells('Expenses:Car')).toEqual([
      '0',
      'EUR 5.00 no price',
      'EUR -5.00 no price',
      'EUR -5.00 no price',
    ]);
    expect(amountCells('Expenses:Travel')).toEqual([
      'GBP 10.00 no price',
      'GBP 10.00 no price',
      '0',
      '0',
    ]);
  });

  it('shows the spending unconverted in the Dashboard widget, marked "no price", with a note', async () => {
    await renderInDom(<BudgetsWidget month={(await loadReport()).month} />);

    expectBudgetRowsMarked();
    expect(rowText('Expenses:Travel')).toContain(
      'EUR 6.00 + GBP 10.00 / GBP 40.00 no price'
    );
    expect(screen.getByText('0 / EUR 40.00').textContent).toMatch(/no price$/);
    expect(textOutsideRows()).toMatch(/no price/i);
  });

  it('shows no note when every amount has a price', async () => {
    const report = await loadReport(`2026/07/02 Shopping
    Expenses:Food   USD 5.00
    Expenses:Fun    USD 2.00
    Assets:Cash

~ Monthly
    Expenses:Food   USD 40.00
    Assets:Cash
`);

    await renderBudgetsPage(report);
    expect(rowText('Expenses:Food')).toContain('USD 5.00');
    expect(rowText('Expenses:Fun')).toContain('USD 2.00');
    expect(document.body.textContent).not.toMatch(/no price/i);

    await renderInDom(<BudgetsWidget month={report.month} />);
    expect(document.body.textContent).toContain('USD 5.00 / USD 40.00');
    expect(document.body.textContent).not.toMatch(/no price/i);
  });
});
