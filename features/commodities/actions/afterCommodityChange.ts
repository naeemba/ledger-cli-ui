import 'server-only';
import { refreshUserForDisplay } from '@/lib/prices/refreshForDisplay';
import { revalidatePath } from 'next/cache';

/** Price what a saved commodity or alias made priceable, then refresh the page. */
export const afterCommodityChange = async (userId: string): Promise<void> => {
  await refreshUserForDisplay(userId);
  revalidatePath('/currencies');
};
