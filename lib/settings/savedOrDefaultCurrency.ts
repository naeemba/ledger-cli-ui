import { env } from '@/lib/env';

/** The user's saved default currency, else the deployment default. */
export const savedOrDefaultCurrency = (saved: string | null | undefined) =>
  saved ?? env.DEFAULT_CURRENCY;
