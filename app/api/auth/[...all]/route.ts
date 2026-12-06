import { auth } from '@/lib/auth';
import { getSession } from '@/lib/auth-server';
import { dropEndedSessionKeys } from '@/lib/crypto/endedSessions';
import { db } from '@/lib/db';
import { createAuthRoute } from '@naeemba/next-starter/auth-route';

const handler = createAuthRoute(auth);

// better-auth endpoints that delete session rows. An ended session must not
// keep its unlocked journal key in memory.
const ENDS_SESSIONS =
  /\/(sign-out|revoke-session|revoke-sessions|revoke-other-sessions)$/;

export const GET = handler.GET;

export const POST = async (request: Request): Promise<Response> => {
  if (!ENDS_SESSIONS.test(new URL(request.url).pathname)) {
    return handler.POST(request);
  }
  const before = await getSession();
  const response = await handler.POST(request);
  if (before) await dropEndedSessionKeys(before.user.id, db);
  return response;
};
