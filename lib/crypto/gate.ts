import 'server-only';
import { getUserCryptoRepository } from '@/lib/crypto';
import { hasSessionDek } from '@/lib/crypto/sessionKeys';

export type CryptoStatus = 'unset' | 'locked' | 'ready';

// The key check comes first: it is in memory, and a held key means setup is
// done, so the common unlocked page load costs no database read. The root
// layout awaits this before rendering anything.
export const cryptoStatus = async (userId: string): Promise<CryptoStatus> => {
  if (await hasSessionDek(userId)) return 'ready';
  return (await getUserCryptoRepository().exists(userId)) ? 'locked' : 'unset';
};
