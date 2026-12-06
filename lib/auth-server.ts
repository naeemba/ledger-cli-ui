import { cache } from 'react';
import 'server-only';
import { auth } from './auth';
import { createServer } from '@naeemba/next-starter/server';

const server = createServer(auth);

// One session lookup per render: the crypto gate, every pull and push and the
// page itself all ask, and each uncached call is a database round trip.
export const getSession = cache(server.getSession);
export const { requireSession } = server;
