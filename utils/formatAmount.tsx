import LedgerAmount from '@/components/LedgerAmount';

const formatAmount = (
  amount: string | undefined | null,
  withUnit: boolean,
  tone?: string
) => <LedgerAmount amount={amount} withUnit={withUnit} tone={tone} />;

export default formatAmount;
