import 'server-only';
import { refreshUserForDisplay } from '@/lib/prices/refreshUserForDisplay';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';

/**
 * Price what a saved commodity or alias made priceable, once the response is
 * sent: the save already rebuilt the price file from stored prices, so only
 * the provider fetch is left, and a slow provider must not hold the dialog
 * open. The new rate shows on the next load of `/currencies`.
 */
export const afterCommodityChange = (userId: string): void => {
  after(() => refreshUserForDisplay(userId));
  revalidatePath('/currencies');
};
