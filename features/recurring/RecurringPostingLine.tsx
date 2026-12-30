'use client';

import { Trash2 } from 'lucide-react';
import { useId } from 'react';
import type { PostingRow } from './recurringPostings';
import { useDecimalMark } from '@/components/DecimalMark';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import AmountInput from '@/features/transactions/AmountInput';
import { decimalsRefusal } from '@/features/transactions/AmountInput.util';
import {
  AccountCombobox,
  CurrencyCombobox,
} from '@/features/transactions/entry/typeForms/fields';
import {
  ALL_ROLES,
  MONEY_ROLES,
  type AccountRole,
} from '@/features/transactions/entry/types/accountRole';
import { cn } from '@/lib/utils';

type Props = {
  /** Starts each field's id: the budget form has lines of its own. */
  idPrefix?: string;
  index: number;
  posting: PostingRow;
  accounts: string[];
  /** What the first line may be: a bill or a salary, or only spending. */
  entryRoles?: AccountRole[];
  accountPlaceholder: string;
  amountPlaceholder?: string;
  /**
   * The line's amount is worked out, not typed: the other side of a bill or
   * a salary takes what the entry line leaves.
   */
  amountDerived?: boolean;
  /** Why the server refused this line's amount, shown under the line. */
  error?: string;
  onChange: (patch: Partial<PostingRow>) => void;
  /** Absent on a form whose lines cannot be removed; null on a line that cannot. */
  onRemove?: (() => void) | null;
};

// The first line is what the entry is for: a bill, or the income a salary
// lands under. The second is the other side: what pays the bill, or what the
// salary is paid into. A line added after those can be any account the
// journal has.
const ENTRY_ROLES: AccountRole[] = ['expense', 'income'];

const RecurringPostingLine = ({
  idPrefix = 'recurring',
  index,
  posting,
  accounts,
  entryRoles = ENTRY_ROLES,
  accountPlaceholder,
  amountPlaceholder = '15.00',
  amountDerived = false,
  error,
  onChange,
  onRemove,
}: Props) => {
  const refusalId = useId();
  const amount = amountDerived ? '' : posting.amount;
  const refusal = decimalsRefusal(amount, useDecimalMark() === ',');
  return (
    <div className="space-y-1">
      <div className="flex flex-col gap-2 rounded-lg border p-2 sm:flex-row sm:items-end sm:rounded-none sm:border-0 sm:p-0">
        <div className="flex-2 space-y-1 sm:flex-1">
          {index === 0 && (
            <Label htmlFor={`${idPrefix}-account-0`}>Account</Label>
          )}
          <AccountCombobox
            id={`${idPrefix}-account-${index}`}
            // Only the first line shows the label; every line reads it.
            aria-label="Account"
            role={
              index === 0 ? entryRoles : index === 1 ? MONEY_ROLES : ALL_ROLES
            }
            // A bare name on the entry line is a bill, not income; one on a line
            // added after the first two is one more thing paid for, or a
            // deduction. Neither is left as a top-level account.
            createUnder={index === 1 ? undefined : 'expense'}
            accounts={accounts}
            value={posting.account}
            onChange={(account) => onChange({ account })}
            placeholder={accountPlaceholder}
          />
        </div>
        <div className="flex items-end gap-2 sm:contents">
          <div className="w-32 space-y-1">
            {index === 0 && (
              <Label htmlFor={`${idPrefix}-amount-${index}`}>Amount</Label>
            )}
            <AmountInput
              id={`${idPrefix}-amount-${index}`}
              aria-label="Amount"
              refusalId={refusalId}
              value={amount}
              onChange={(amount) => onChange({ amount })}
              placeholder={amountDerived ? 'Worked out' : amountPlaceholder}
              disabled={amountDerived}
            />
          </div>
          {/* Empty on a worked-out line: kept from `sm` up, where it holds the
            column, and dropped on a phone, where it is only a gap. */}
          <div
            className={cn('w-24 space-y-1', amountDerived && 'hidden sm:block')}
          >
            {index === 0 && (
              <Label htmlFor={`${idPrefix}-currency-${index}`}>Currency</Label>
            )}
            {/* The picker uppercases a typed code: ledger reads `usd` and
              `USD` as two commodities. A worked-out amount is in the
              entry's currency, so there is none to pick. */}
            {!amountDerived && (
              <CurrencyCombobox
                id={`${idPrefix}-currency-${index}`}
                value={posting.currency}
                onChange={(currency) => onChange({ currency })}
              />
            )}
          </div>
          {onRemove !== undefined && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove posting"
              onClick={onRemove ?? undefined}
              disabled={onRemove === null}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
      {refusal && (
        <p id={refusalId} role="status" className="text-destructive text-xs">
          {refusal}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  );
};

export default RecurringPostingLine;
