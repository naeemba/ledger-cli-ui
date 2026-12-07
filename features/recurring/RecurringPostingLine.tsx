'use client';

import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AccountCombobox } from '@/features/transactions/entry/typeForms/fields';
import {
  ALL_ROLES,
  MONEY_ROLES,
  classifyAccount,
  type AccountRole,
} from '@/features/transactions/entry/types/accountRole';

export type PostingRow = {
  id?: string;
  account: string;
  amount: string;
  currency: string;
};

type Props = {
  index: number;
  posting: PostingRow;
  accounts: string[];
  baseCurrency: string;
  removable: boolean;
  onChange: (patch: Partial<PostingRow>) => void;
  onRemove: () => void;
};

// The first line is what the entry is for: a bill, or the income a salary
// lands under. The second is the other side: what pays the bill, or what the
// salary is paid into. A line added after those can be anything, so a name
// typed there is kept as typed.
const ENTRY_ROLES: AccountRole[] = ['expense', 'income'];
const roleOfLine = (index: number): AccountRole | AccountRole[] =>
  index === 0 ? ENTRY_ROLES : index === 1 ? MONEY_ROLES : ALL_ROLES;

const RecurringPostingLine = ({
  index,
  posting,
  accounts,
  baseCurrency,
  removable,
  onChange,
  onRemove,
}: Props) => {
  // The amount is saved with the sign as typed, and ledger books income as a
  // negative: a salary typed as 5000 would take 5000 out of the account it is
  // paid into. Say so rather than flip the sign here.
  const isIncome = index === 0 && classifyAccount(posting.account) === 'income';
  const hintId = `recurring-amount-hint-${index}`;

  return (
    <div className="space-y-1">
      <div className="flex flex-col gap-2 rounded-lg border p-2 sm:flex-row sm:items-end sm:rounded-none sm:border-0 sm:p-0">
        <div className="flex-2 space-y-1 sm:flex-1">
          {index === 0 && <Label htmlFor="recurring-account-0">Account</Label>}
          <AccountCombobox
            id={`recurring-account-${index}`}
            role={roleOfLine(index)}
            // A bare name on the entry line is a bill, not income.
            createUnder={index === 0 ? 'expense' : undefined}
            accounts={accounts}
            value={posting.account}
            onChange={(account) => onChange({ account })}
            placeholder={
              index === 0 ? 'Expenses:Subscriptions:Netflix' : 'Assets:Checking'
            }
          />
        </div>
        <div className="flex items-end gap-2 sm:contents">
          <div className="w-32 space-y-1">
            {index === 0 && (
              <Label htmlFor={`recurring-amount-${index}`}>Amount</Label>
            )}
            <Input
              id={`recurring-amount-${index}`}
              type="number"
              step="any"
              inputMode="decimal"
              value={posting.amount}
              onChange={(e) => onChange({ amount: e.target.value })}
              placeholder={isIncome ? '-5000.00' : '15.00'}
              aria-describedby={isIncome ? hintId : undefined}
            />
          </div>
          <div className="w-24 space-y-1">
            {index === 0 && (
              <Label htmlFor={`recurring-currency-${index}`}>Currency</Label>
            )}
            <Input
              id={`recurring-currency-${index}`}
              value={posting.currency}
              onChange={(e) => onChange({ currency: e.target.value })}
              placeholder={baseCurrency}
            />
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
      {isIncome && (
        <p id={hintId} className="text-muted-foreground text-xs">
          Income is entered as a negative amount, e.g. -5000.
        </p>
      )}
    </div>
  );
};

export default RecurringPostingLine;
