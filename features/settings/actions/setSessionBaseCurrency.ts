'use server';

import { getOptionalUser } from '@/lib/auth/require-user';
import { priceService } from '@/lib/prices';
import { rateLimit, WRITE } from '@/lib/rate-limit';
import { baseCurrencySchema, COOKIE_NAME } from '@/lib/settings';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';

export type SetSessionBaseCurrencyResult =
  { ok: true } | { ok: false; message: string };

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export const setSessionBaseCurrencyAction = async (
  value: unknown
): Promise<SetSessionBaseCurrencyResult> => {
  const parsed = baseCurrencySchema.safeParse(value);
  if (!parsed.success) return { ok: false, message: 'Invalid currency code.' };

  const jar = await cookies();
  jar.set(COOKIE_NAME, parsed.data, {
    maxAge: ONE_YEAR_SECONDS,
    sameSite: 'lax',
    httpOnly: false,
    path: '/',
  });
  // Same as saving a default: price the currency and rebuild the price file
  // so `-X` has a path to it. Rate-limited, since a first-time currency is a
  // provider call; over the limit the switch still applies with the prices on
  // file.
  const user = await getOptionalUser();
  if (user && rateLimit(WRITE, user.id).allowed) {
    await priceService.priceDisplayCurrency(user.id, parsed.data);
  }
  revalidatePath('/', 'layout');
  return { ok: true };
};
