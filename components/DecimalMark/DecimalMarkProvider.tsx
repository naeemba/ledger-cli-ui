'use client';

import { createContext, use, type ReactNode } from 'react';
import type { DecimalMark } from '@/utils/amountParts';

const DecimalMarkContext = createContext<DecimalMark | Promise<DecimalMark>>(
  '.'
);

/** The journal's decimal mark, for reading an amount rendered or typed. */
export const useDecimalMark = (): DecimalMark => {
  const mark = use(DecimalMarkContext);
  return typeof mark === 'string' ? mark : use(mark);
};

/**
 * Takes the mark as a promise, so the root layout does not hold the page back
 * for the journal read that finds it.
 */
const DecimalMarkProvider = ({
  mark,
  children,
}: {
  mark: DecimalMark | Promise<DecimalMark>;
  children: ReactNode;
}) => <DecimalMarkContext value={mark}>{children}</DecimalMarkContext>;

export default DecimalMarkProvider;
