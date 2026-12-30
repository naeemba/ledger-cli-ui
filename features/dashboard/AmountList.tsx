import { Fragment } from 'react';
import LedgerAmount from '@/components/LedgerAmount';

/** Ledger amounts inline, each with its unit, separated by commas. */
const AmountList = ({ lines }: { lines: string[] }) =>
  lines.map((line, index) => (
    <Fragment key={line}>
      {index > 0 && ', '}
      <LedgerAmount amount={line} withUnit />
    </Fragment>
  ));

export default AmountList;
