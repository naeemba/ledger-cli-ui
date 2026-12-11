import { commodityName } from './commodityName';
import { env } from '@/lib/env';

/**
 * The user's saved default currency and the deployment default, both named as
 * ledger prints them like the resolved base, so a default saved as an alias
 * (`AUD`) is not taken for an override of `AU$`. `effective` is the one in force.
 */
export const savedDefaultCurrency = (
  saved: string | null | undefined,
  aliasMap: ReadonlyMap<string, string>
) => {
  const savedDefault = saved ? commodityName(saved, aliasMap) : null;
  const envFallback = commodityName(env.DEFAULT_CURRENCY, aliasMap);
  return { savedDefault, envFallback, effective: savedDefault ?? envFallback };
};
