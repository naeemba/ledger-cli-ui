import { eq } from 'drizzle-orm';
import 'server-only';
import { dropUserSessionDeks } from './sessionKeys';
import type { DbInstance } from '@/lib/db/connection';
import { session } from '@naeemba/next-starter/schema';

/**
 * Drop the in-RAM keys of every session of `userId` that no longer exists in
 * the database: run after sign-out or a revoke, which delete session rows. The
 * lookup already refuses a key whose session is gone; this frees it.
 */
export const dropEndedSessionKeys = async (
  userId: string,
  db: DbInstance
): Promise<void> => {
  const live = await db
    .select({ id: session.id })
    .from(session)
    .where(eq(session.userId, userId));
  dropUserSessionDeks(userId, new Set(live.map((row) => row.id)));
};
