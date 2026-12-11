import Link from 'next/link';

/**
 * Why a `nomarket` commodity has no price date or history: ledger's `prices`
 * report skips it, though `-X` still values it.
 */
export const NomarketNote = () => (
  <span className="block text-xs font-normal text-muted-foreground">
    marked nomarket — ledger hides its history; untick it on{' '}
    <Link href="/currencies" className="underline">
      Currencies
    </Link>{' '}
    to show dates
  </span>
);
