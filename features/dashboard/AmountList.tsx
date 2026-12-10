import { Fragment } from 'react';
import formatAmount from '@/utils/formatAmount';

/** Ledger amounts inline, each with its unit, separated by commas. */
const AmountList = ({ lines }: { lines: string[] }) =>
  lines.map((line, index) => (
    <Fragment key={line}>
      {index > 0 && ', '}
      {formatAmount(line, true)}
    </Fragment>
  ));

export default AmountList;
