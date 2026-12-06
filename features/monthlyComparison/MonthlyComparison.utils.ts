import {
  cashFlowArgs,
  parseMonthlyTotals,
  type CashFlowRow,
} from '@/lib/monthly/parse';
import runLedger from '@/utils/runLedger';

const fetchMonthly = async (
  query: string,
  currency: string,
  invert: boolean
): Promise<Map<string, number>> => {
  const stdout = await runLedger(cashFlowArgs(query, currency, invert), {
    sortByDate: false,
  });
  return parseMonthlyTotals(stdout);
};

export type { CashFlowRow };

export const getCashFlow = async (currency: string): Promise<CashFlowRow[]> => {
  const [expensesMap, incomeMap] = await Promise.all([
    fetchMonthly('^Expenses', currency, false),
    fetchMonthly('^Income', currency, true),
  ]);
  const allDates = new Set([...expensesMap.keys(), ...incomeMap.keys()]);
  return Array.from(allDates)
    .map((date) => {
      const expenses = expensesMap.get(date) ?? 0;
      const income = incomeMap.get(date) ?? 0;
      return { date: new Date(date), expenses, income, net: income - expenses };
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
};
