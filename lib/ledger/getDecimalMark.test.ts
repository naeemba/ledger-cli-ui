import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDecimalMark } from './getDecimalMark';
import { getOptionalUser } from '@/lib/auth/require-user';
import { journalService } from '@/lib/journal';
import runLedger from '@/utils/runLedger';

vi.mock('@/lib/auth/require-user', () => ({ getOptionalUser: vi.fn() }));
vi.mock('@/utils/runLedger', () => ({ default: vi.fn() }));

vi.mock('@/lib/journal', () => ({
  journalService: { usesDecimalComma: vi.fn(async () => false) },
}));

describe('getDecimalMark', () => {
  beforeEach(() => {
    vi.mocked(getOptionalUser).mockResolvedValue({ id: 'owner' } as never);
    vi.mocked(runLedger).mockReset().mockResolvedValue('0,5\n');
  });

  it("answers the journal's mark", async () => {
    expect(await getDecimalMark()).toBe(',');
  });

  it('reads the option of a journal with no posting to print', async () => {
    vi.mocked(runLedger).mockResolvedValue('');
    expect(await getDecimalMark()).toBe('.');
    vi.mocked(journalService.usesDecimalComma).mockResolvedValueOnce(true);
    expect(await getDecimalMark()).toBe(',');
  });

  it('answers a point for a journal ledger refuses, so the layout renders', async () => {
    vi.mocked(runLedger).mockRejectedValue(new Error('While parsing file'));
    expect(await getDecimalMark()).toBe('.');
  });

  it('runs no ledger for a visitor who is not signed in', async () => {
    vi.mocked(getOptionalUser).mockResolvedValue(null);
    expect(await getDecimalMark()).toBe('.');
    expect(runLedger).not.toHaveBeenCalled();
  });
});
