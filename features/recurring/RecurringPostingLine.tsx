'use client';

import { Trash2 } from 'lucide-react';
import type { PostingRow } from './recurringPostings';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import AmountInput from '@/features/transactions/AmountInput';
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
  index: number;
  posting: PostingRow;
  accounts: string[];
  removable: boolean;
  /**
   * The line's amount is worked out, not typed: the other side of a bill or
   * a salary takes what the entry line leaves.
   */
  amountDerived?: boolean;
  onChange: (patch: Partial<PostingRow>) => void;
  onRemove: () => void;
};

// The first line is what the entry is for: a bill, or the income a salary
// lands under. The second is the other side: what pays the bill, or what the
// salary is paid into. A line added after those can be any account the
// journal has.
const ENTRY_ROLES: AccountRole[] = ['expense', 'income'];
const roleOfLine = (index: number): AccountRole | AccountRole[] =>
  index === 0 ? ENTRY_ROLES : index === 1 ? MONEY_ROLES : ALL_ROLES;

const RecurringPostingLine = ({
  index,
  posting,
  accounts,
  removable,
  amountDerived = false,
  onChange,
  onRemove,
}: Props) => (
  <div className="flex flex-col gap-2 rounded-lg border p-2 sm:flex-row sm:items-end sm:rounded-none sm:border-0 sm:p-0">
    <div className="flex-2 space-y-1 sm:flex-1">
      {index === 0 && <Label htmlFor="recurring-account-0">Account</Label>}
      <AccountCombobox
        id={`recurring-account-${index}`}
        role={roleOfLine(index)}
        // A bare name on the entry line is a bill, not income; one on a line
        // added after the first two is one more thing paid for, or a
        // deduction. Neither is left as a top-level account.
        createUnder={index === 1 ? undefined : 'expense'}
        accounts={accounts}
        value={posting.account}
        onChange={(account) => onChange({ account })}
        placeholder={index === 0 ? 'Netflix' : index === 1 ? 'Checking' : 'Tax'}
      />
    </div>
    <div className="flex items-end gap-2 sm:contents">
      <div className="w-32 space-y-1">
        {index === 0 && (
          <Label htmlFor={`recurring-amount-${index}`}>Amount</Label>
        )}
        <AmountInput
          id={`recurring-amount-${index}`}
          value={amountDerived ? '' : posting.amount}
          onChange={(amount) => onChange({ amount })}
          placeholder={amountDerived ? 'Worked out' : '15.00'}
          disabled={amountDerived}
        />
      </div>
      {/* Empty on a worked-out line: kept from `sm` up, where it holds the
            column, and dropped on a phone, where it is only a gap. */}
      <div className={cn('w-24 space-y-1', amountDerived && 'hidden sm:block')}>
        {index === 0 && (
          <Label htmlFor={`recurring-currency-${index}`}>Currency</Label>
        )}
        {/* The picker uppercases a typed code: ledger reads `usd` and
              `USD` as two commodities. A worked-out amount is in the
              entry's currency, so there is none to pick. */}
        {!amountDerived && (
          <CurrencyCombobox
            id={`recurring-currency-${index}`}
            value={posting.currency}
            onChange={(currency) => onChange({ currency })}
          />
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Remove posting"
        onClick={onRemove}
        disabled={!removable}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  </div>
);

export default RecurringPostingLine;
