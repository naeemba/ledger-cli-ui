/** Amounts ledger has no price for, one per line in their own currency. */
const NoPriceAmounts = ({ amounts = [] }: { amounts?: string[] }) =>
  amounts.map((amount) => (
    <span key={amount} className="block whitespace-nowrap">
      {amount} <span className="text-muted-foreground text-xs">no price</span>
    </span>
  ));

export default NoPriceAmounts;
