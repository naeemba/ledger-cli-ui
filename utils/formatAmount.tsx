import { parseAmountParts } from '@/utils/amountParts';

// Adds comma thousands separators to the integer part of a numeric string
// while preserving its original decimal places. Operates on the string (not a
// parsed Number) so ledger's display precision — including trailing zeros — is
// kept intact.
export const groupThousands = (absNumStr: string): string => {
  const [intPart, decPart] = absNumStr.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart !== undefined ? `${grouped}.${decPart}` : grouped;
};

// `tone` replaces the colour the sign would give, for a figure whose meaning
// is not its sign (an expense is positive in ledger).
const formatAmountWithoutUnit = (str: string, unit?: string, tone?: string) => {
  const fixedStr = str.replaceAll(',', '');
  const grouped = groupThousands(fixedStr.replace(/^-/, ''));
  if (Number(fixedStr) < 0) {
    return (
      <span className={`font-medium ${tone ?? 'text-negative'} tabular-nums`}>
        {unit}&nbsp;({grouped})
      </span>
    );
  } else {
    return (
      <span className={`font-medium ${tone ?? 'text-positive'} tabular-nums`}>
        {unit}&nbsp;{grouped}
      </span>
    );
  }
};

const formatAmount = (
  str: string | undefined | null,
  withUnit: boolean,
  tone?: string
) => {
  if (!str || !str.trim()) {
    return <span className="text-muted-foreground">—</span>;
  }
  const { unit, magnitude, negative } = parseAmountParts(str);
  // No numeric token was found (e.g. a bare commodity word) — render the raw
  // string rather than dropping it.
  if (magnitude === '') {
    return formatAmountWithoutUnit(str, undefined, tone);
  }
  const signedNumber = `${negative ? '-' : ''}${magnitude}`;
  return formatAmountWithoutUnit(
    signedNumber,
    withUnit ? unit || undefined : undefined,
    tone
  );
};

export default formatAmount;
