'use client';

import React from 'react';
import { ALL_ROLES } from '../types/accountRole';
import { ADJUSTMENTS_ACCOUNT } from '../types/fixBalance';
import { AccountField } from './fields';

type Props = {
  accounts: string[];
  value: string;
  onChange: (differenceAccount: string) => void;
};

/** Where a balance fix books its difference. Shared by the full-page and
 * quick forms. */
export function DifferenceAccountField({
  accounts,
  value,
  onChange,
}: Props): React.JSX.Element {
  return (
    <AccountField
      label="Difference goes to"
      role={ALL_ROLES}
      // A journal with no adjustments yet does not have the default, which
      // should still be there to pick again without typing it.
      accounts={[...accounts, ADJUSTMENTS_ACCOUNT]}
      value={value}
      onChange={onChange}
    />
  );
}
