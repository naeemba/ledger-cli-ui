import { isAuthPath } from '@/components/AppShell/authPaths';
import { isCryptoPath } from '@/components/AppShell/cryptoPaths';
import { isPublicPath } from '@/components/AppShell/publicPaths';
import { isPrefetchRequest } from '@/components/crypto/isPrefetchRequest';
import { getOptionalUser } from '@/lib/auth/require-user';
import { cryptoStatus } from '@/lib/crypto/gate';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

/** Server gate: routes set-up-incomplete users to /crypto/setup and locked
 * users to /crypto/unlock, carrying the page they asked for back as
 * `callbackUrl`. No-op on auth/public/crypto paths.
 *
 * The root layout awaits it before building anything else: the chrome slots it
 * renders (the base-currency banner and picker) run ledger, and a locked one
 * throws LockedError. Rendered beside them, that error could reach the shell
 * before this redirect did, and the reload answered 500 with an error document
 * the browser then retried as `/crypto/unlock?_rsc=` until it ran out of
 * sockets. Thrown first, the redirect is the shell's only outcome: a plain 307.
 *
 * Correctness is still backstopped by LockedError at the data layer: a pull or
 * push from a session with no key refuses an encrypted journal, so a route or
 * server action that skips this gate cannot read or write it either. */
export async function enforceCryptoGate(): Promise<void> {
  const h = await headers();
  const pathname = h.get('x-pathname') ?? '';
  if (
    !pathname ||
    isAuthPath(pathname) ||
    isPublicPath(pathname) ||
    isCryptoPath(pathname)
  ) {
    return;
  }
  const user = await getOptionalUser();
  if (!user) return; // proxy already redirects unauthenticated users

  // A prefetch RSC request that receives a redirect is retried by the App
  // Router in a tight loop (vercel/next.js#48438). After a deploy drops the
  // in-RAM DEK, every route bounces to /crypto/unlock, so prefetched nav links
  // (sidebar/header) would replay that redirect endlessly — the `unlock?_rsc`
  // storm + blank screen the user sees. Never redirect a prefetch; the real
  // navigation or full reload that follows redirects normally, and the data
  // layer's LockedError is the hard backstop regardless.
  if (isPrefetchRequest(h)) return;

  const status = await cryptoStatus(user.id);
  if (status === 'unset') redirect('/crypto/setup');
  if (status === 'locked') {
    const callbackUrl = pathname + (h.get('x-search') ?? '');
    redirect(`/crypto/unlock?${new URLSearchParams({ callbackUrl })}`);
  }
}
