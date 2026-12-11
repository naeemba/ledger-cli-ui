import Link from 'next/link';

type Props = {
  /** The file to hand-edit, or null when the Currencies page edits the flag. */
  file: string | null;
};

/**
 * Why a `nomarket` commodity has no price date or history: ledger's `prices`
 * report skips it, though `-X` still values it. Worded so it also holds for a
 * commodity that was never priced at all.
 */
export const NomarketNote = ({ file }: Props) => (
  <span className="block text-xs font-normal text-muted-foreground">
    marked nomarket — ledger hides any price history it has;{' '}
    {file === null ? (
      <>
        untick it on{' '}
        <Link href="/currencies" className="underline">
          Currencies
        </Link>{' '}
        to show it
      </>
    ) : (
      <>
        remove <code>nomarket</code> from its <code>commodity</code> block in{' '}
        {file} to show it
      </>
    )}
  </span>
);
