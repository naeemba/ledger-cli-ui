import type { DebtAmount } from './parse';

/**
 * Shown when one person holds more than one currency: most often a debt in one
 * currency and its repayment in another, entered as two unrelated amounts, so
 * the base-converted net reads as a debt although the two are square. The
 * original repayment has to go, or re-entering it records it twice.
 */
export const SeveralCurrenciesNote = ({
  balances,
}: {
  balances: DebtAmount[];
}) =>
  balances.length > 1 ? (
    <p className="text-xs text-muted-foreground">
      Balances in several currencies. If a repayment was entered in a different
      currency than the debt, delete that entry and record it again with Settle
      up, filling in the amount in the other currency.
    </p>
  ) : null;
