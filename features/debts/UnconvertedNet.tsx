/**
 * Stands in for the net when ledger cannot convert a person's balance to the
 * base currency: says so rather than show a figure ledger did not produce.
 */
export const UnconvertedNet = ({ base }: { base: string }) => (
  <span className="text-muted-foreground">
    Can&apos;t convert to {base.toUpperCase()}: a currency below has no price
  </span>
);
