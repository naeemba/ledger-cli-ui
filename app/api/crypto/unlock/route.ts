import { auditService, auditRequestMeta } from '@/lib/audit';
import { requireSession } from '@/lib/auth-server';
import { getUserCryptoRepository } from '@/lib/crypto';
import { setSessionDek } from '@/lib/crypto/sessionKeys';
import { decodeDek } from '@/lib/crypto/transport';
import { rateLimit, UNLOCK } from '@/lib/rate-limit';
import { NextResponse, type NextRequest } from 'next/server';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const { user, session } = await requireSession();

  const limit = rateLimit(UNLOCK, user.id);
  if (!limit.allowed) {
    const retryAfter = Math.ceil((limit.resetAt - Date.now()) / 1000);
    return NextResponse.json(
      { error: 'Too many unlock attempts. Please wait a moment.' },
      {
        status: 429,
        headers: { 'Retry-After': String(Math.max(1, retryAfter)) },
      }
    );
  }

  if (!(await getUserCryptoRepository().exists(user.id))) {
    await auditService.record(user.id, {
      action: 'crypto.unlock',
      result: 'failure',
      detail: { reason: 'not-set-up' },
      ...(await auditRequestMeta()),
    });
    return NextResponse.json(
      { error: 'Encryption is not set up for this account.' },
      { status: 409 }
    );
  }

  let dek: Buffer;
  try {
    const body = (await req.json()) as { dek?: unknown };
    dek = decodeDek(body?.dek);
  } catch (e) {
    await auditService.record(user.id, {
      action: 'crypto.unlock',
      result: 'failure',
      detail: { reason: 'decode' },
      ...(await auditRequestMeta()),
    });
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Bad request' },
      { status: 400 }
    );
  }

  // This browser's session only: another session of the same user stays locked.
  setSessionDek(
    { id: session.id, userId: user.id, expiresAt: session.expiresAt },
    dek
  );
  await auditService.record(user.id, {
    action: 'crypto.unlock',
    result: 'success',
    ...(await auditRequestMeta()),
  });
  return new NextResponse(null, { status: 204 });
}
