import { cache } from 'react';
import 'server-only';
import { auth } from './auth';
import { createServer } from '@naeemba/next-starter/server';
import { redirect } from 'next/navigation';

const server = createServer(auth);

// One session lookup per render: the crypto gate, every pull and push, every
// requireUser() and the page itself all ask, and each uncached call is a
// database round trip. requireSession is built on the cached lookup for that
// reason: the package's own calls its uncached getSession.
export const getSession = cache(server.getSession);

export const requireSession = async () => {
  const current = await getSession();
  if (!current) redirect('/sign-in');
  return current;
};
