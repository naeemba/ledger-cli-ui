import { cache } from 'react';
import 'server-only';
import { commodityName } from './commodityName';
import { COOKIE_NAME } from './cookieName';
import { getCommodityAliasMap } from './getCommodityDeclarations';
import { userSettingRepository } from './instances';
import { baseCurrencySchema } from './schema';
import { getOptionalUser } from '@/lib/auth/require-user';
import { env } from '@/lib/env';
import { createLogger } from '@/lib/log';
import { cookies } from 'next/headers';

const log = createLogger('settings');

const chosenBaseCurrency = async (): Promise<string> => {
  const jar = await cookies();
  const cookieValue = jar.get(COOKIE_NAME)?.value;
  if (cookieValue) {
    const parsed = baseCurrencySchema.safeParse(cookieValue);
    if (parsed.success) return parsed.data;
  }

  const user = await getOptionalUser();
  if (user) {
    try {
      const row = await userSettingRepository.get(user.id);
      if (row?.baseCurrency) return row.baseCurrency;
    } catch (e) {
      // ~20 pages read the base currency, mostly outside a try/catch. A DB
      // hiccup here shouldn't 500 every one of them — degrade to the default.
      log.error({ err: e }, 'failed to read user setting');
    }
  }

  return env.DEFAULT_CURRENCY;
};

/**
 * The currency reports are shown in, named as ledger prints it: a base saved
 * as an alias (`AUD`) comes back as its commodity (`AU$`), so a label beside a
 * figure matches the figure. `-X AUD` and `-X AU$` give the same figures. The
 * alias of a commodity that needs quoting stays the alias (see commodityName).
 */
export const getBaseCurrency = cache(async (): Promise<string> => {
  const [chosen, aliasMap] = await Promise.all([
    chosenBaseCurrency(),
    getCommodityAliasMap(),
  ]);
  return commodityName(chosen, aliasMap);
});
