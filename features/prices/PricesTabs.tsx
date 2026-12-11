'use client';

import { useState } from 'react';
import { KnownPricesView } from './KnownPricesView';
import { PriceCurrencyToggle } from './PriceCurrencyToggle';
import { PricesView } from './PricesView';
import PageContainer from '@/components/PageContainer';
import type { ManualPrice } from '@/db/schema';
import { TabBar } from '@/features/transactions/entry/TabBar';
import type { KnownPrice } from '@/lib/prices';

type Props = {
  known: KnownPrice[];
  /** Held symbols the journal marks `nomarket`. */
  nomarket: string[];
  prices: ManualPrice[];
  commodities: string[];
  baseCurrency: string;
  baseMode: boolean;
};

const TABS = [
  { id: 'known', label: 'Known prices' },
  { id: 'manual', label: 'Manual entry' },
];

export const PricesTabs = ({
  known,
  nomarket,
  prices,
  commodities,
  baseCurrency,
  baseMode,
}: Props) => {
  const [active, setActive] = useState('known');

  return (
    <PageContainer>
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Prices</h1>
        {active === 'known' && (
          <PriceCurrencyToggle
            baseMode={baseMode}
            baseCurrency={baseCurrency}
          />
        )}
      </header>
      <TabBar tabs={TABS} active={active} onSelect={setActive} />
      {active === 'known' ? (
        <KnownPricesView rows={known} nomarket={nomarket} />
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            Record exchange rates for commodities (e.g. KIRT) your price
            provider doesn&apos;t cover. Each rate is dated, so historical
            reports use the rate in effect at the time.
          </p>
          <PricesView
            prices={prices}
            commodities={commodities}
            baseCurrency={baseCurrency}
          />
        </>
      )}
    </PageContainer>
  );
};
