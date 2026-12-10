import 'server-only';
import { priceService } from './index';
import type { PriceService } from './service';
import { cryptoStatus } from '@/lib/crypto/gate';
import { createLogger } from '@/lib/log';
import { pullLocked } from '@/lib/storage';

const log = createLogger('prices');

type Rebuilder = Pick<PriceService, 'regenerateUserPriceDb'>;

/**
 * Users whose price file this process has rebuilt, or is rebuilding. Outside
 * this, the file is rewritten only by the daily fetch, a manual price or a
 * display-currency change, so a deploy that changes how prices are written
 * would leave the file the previous build wrote in place until the next daily
 * run. Rebuilding once per user per process makes a deploy take effect on the
 * user's first read.
 */
const rebuilt = new Map<string, Promise<void>>();

/** True once the file is rebuilt; false when the next read should try again. */
const rebuild = async (
  userId: string,
  service: Rebuilder
): Promise<boolean> => {
  try {
    // A locked journal cannot be pulled, so a rebuild would read an empty
    // stub and write a file that names no alias. Wait for the unlock.
    if ((await cryptoStatus(userId)) === 'locked') return false;
    // The rebuild writes from the stub when its own pull fails, so a failed
    // pull here, on a fresh disk, is the same as a locked journal: retry.
    await pullLocked(userId);
    await service.regenerateUserPriceDb(userId);
    return true;
  } catch (error) {
    // The read goes on with the file already on disk.
    log.warn({ err: error }, 'price database rebuild on first read failed');
    return false;
  }
};

/** Rebuild the user's price file the first time this process reads their journal. Never throws. */
export const rebuildPriceDbOnFirstRead = (
  userId: string,
  service: Rebuilder = priceService
): Promise<void> => {
  let pending = rebuilt.get(userId);
  if (!pending) {
    pending = rebuild(userId, service).then((done) => {
      if (!done) rebuilt.delete(userId);
    });
    rebuilt.set(userId, pending);
  }
  return pending;
};
