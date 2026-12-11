import { PriceHistoryView } from '@/features/prices';
import { requireUser } from '@/lib/auth/require-user';
import { priceService } from '@/lib/prices';
import { nomarketDeclaration } from '@/lib/prices/nomarket';
import { getCommodityDeclarations } from '@/lib/settings/getCommodityDeclarations';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

const PriceHistoryPage = async ({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) => {
  const user = await requireUser();
  const { symbol: symbolParam } = await params;
  const symbol = decodeURIComponent(symbolParam);

  const held = await priceService.listHeldCommodities(user.id);
  if (!held.includes(symbol)) notFound();

  const points = await priceService.listPriceHistory(user.id, symbol);
  // Only an empty history needs the reason.
  const nomarket =
    points.length === 0
      ? nomarketDeclaration(symbol, await getCommodityDeclarations())
      : undefined;
  return (
    <PriceHistoryView symbol={symbol} points={points} nomarket={nomarket} />
  );
};

export default PriceHistoryPage;
