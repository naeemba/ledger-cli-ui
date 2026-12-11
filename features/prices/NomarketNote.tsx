import Link from 'next/link';

type Props = {
  /** Every file whose `commodity` block sets the flag; see nomarketDeclaration. */
  files: string[];
};

/**
 * Why a `nomarket` commodity has no price date or history: ledger's `prices`
 * report skips it, though `-X` still values it. Worded so it also holds for a
 * commodity that was never priced at all. Currencies has a row per block, and
 * ledger keeps the flag while any one of them sets it, so the note asks for
 * every row when there is more than one.
 */
export const NomarketNote = ({ files }: Props) => {
  const currencies = (
    <Link href="/currencies" className="underline">
      Currencies
    </Link>
  );
  return (
    <span className="block text-xs font-normal text-muted-foreground">
      marked nomarket — ledger hides any price history it has;{' '}
      {files.length > 1 ? (
        <>
          untick it on each of its rows on {currencies} ({files.join(', ')}) to
          show it
        </>
      ) : (
        <>
          untick it on {currencies} (its {files[0]} row) to show it
        </>
      )}
    </span>
  );
};
