import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDecimalMark } from './getDecimalMark';
import { getOptionalUser } from '@/lib/auth/require-user';
import { journalRepository, journalService } from '@/lib/journal';
import { withLedgerJournal } from '@/lib/test-utils/ledger';

vi.mock('@/lib/auth/require-user', () => ({ getOptionalUser: vi.fn() }));
vi.mock('@/lib/journal', () => ({
  journalService: { usesDecimalComma: vi.fn() },
  journalRepository: { getLayout: vi.fn() },
}));

describe('getDecimalMark', () => {
  beforeEach(() => {
    vi.mocked(getOptionalUser).mockResolvedValue({ id: 'owner' } as never);
    vi.mocked(journalService.usesDecimalComma).mockReset();
    vi.mocked(journalRepository.getLayout).mockReset();
  });

  it.each([
    [true, ','],
    [false, '.'],
  ])('answers for an option set to %s: %s', async (isSet, mark) => {
    vi.mocked(journalService.usesDecimalComma).mockResolvedValue(isSet);
    expect(await getDecimalMark()).toBe(mark);
  });

  it.each([
    ['--decimal-comma\n', ','],
    ['; no option\n', '.'],
  ])(
    'reads %j from the local copy when storage is out of reach',
    async (journal, mark) => {
      vi.mocked(journalService.usesDecimalComma).mockRejectedValue(
        new Error('storage unreachable')
      );
      await withLedgerJournal(journal, async (_run, mainPath) => {
        vi.mocked(journalRepository.getLayout).mockResolvedValue({
          mainPath,
          priceDbPath: null,
          userPriceDbPath: null,
        } as never);
        expect(await getDecimalMark()).toBe(mark);
      });
    }
  );

  it('answers a point when the local copy fails too, so the layout renders', async () => {
    const failure = new Error('unreachable');
    vi.mocked(journalService.usesDecimalComma).mockRejectedValue(failure);
    vi.mocked(journalRepository.getLayout).mockRejectedValue(failure);
    expect(await getDecimalMark()).toBe('.');
  });

  it('reads no journal for a visitor who is not signed in', async () => {
    vi.mocked(getOptionalUser).mockResolvedValue(null);
    expect(await getDecimalMark()).toBe('.');
    expect(journalService.usesDecimalComma).not.toHaveBeenCalled();
  });
});
