import { PriceHistoryView } from '@/features/prices';
import { requireUser } from '@/lib/auth/require-user';
import { commodityDefinitionService } from '@/lib/commodities';
import { unquote } from '@/lib/commodities/blocks';
import { priceService } from '@/lib/prices';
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

  const [points, nomarketSymbols] = await Promise.all([
    priceService.listPriceHistory(user.id, symbol),
    commodityDefinitionService.nomarketSymbols(user.id),
  ]);
  return (
    <PriceHistoryView
      symbol={symbol}
      points={points}
      nomarket={nomarketSymbols.has(unquote(symbol))}
    />
  );
};

export default PriceHistoryPage;
