import { Info } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { getOptionalUser } from '@/lib/auth/require-user';
import { env } from '@/lib/env';
import { getBaseCurrency, getMissingRateCommodities } from '@/lib/settings';
import Link from 'next/link';

const BaseCurrencyBanner = async () => {
  const user = await getOptionalUser();
  if (!user) return null;

  const [base, { unconverted }] = await Promise.all([
    getBaseCurrency(),
    getMissingRateCommodities(),
  ]);

  if (unconverted.length === 0) return null;
  // The daily job only runs when the scheduler is on; otherwise rates move
  // only on an import or a switch to a currency not priced yet.
  const refreshNote = env.PRICE_REFRESH_ENABLED
    ? `Fetched rates update daily at ${String(env.PRICE_REFRESH_HOUR).padStart(2, '0')}:00 server time`
    : 'Fetched rates update when you import, or when you switch to a currency not priced yet';

  return (
    <Alert className="mx-auto mt-4 w-full max-w-7xl">
      <Info className="size-4" />
      <AlertDescription>
        Some amounts couldn&apos;t be converted to <strong>{base}</strong>.
        Missing exchange rates from: <strong>{unconverted.join(', ')}</strong>.
        Affected reports show original currencies inline. {refreshNote}; for a
        currency the price provider doesn&apos;t cover, add a manual rate on the{' '}
        <Link href="/prices" className="underline">
          Prices
        </Link>{' '}
        page.
      </AlertDescription>
    </Alert>
  );
};

export default BaseCurrencyBanner;
