import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveMonthlyCheckAction } from './saveMonthlyCheck';

const { addTransactionsAudited, saveMonthlyCheckAccounts } = vi.hoisted(() => ({
  addTransactionsAudited: vi.fn(),
  saveMonthlyCheckAccounts: vi.fn(),
}));

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'alice' }),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: () => ({ allowed: true }),
  WRITE: 'write',
  RATE_LIMIT_MESSAGE: 'Too many requests.',
}));

vi.mock('@/features/transactions/actions/addTransactionAudited', () => ({
  addTransactionsAudited,
}));

vi.mock('@/lib/settings', () => ({
  userSettingService: { saveMonthlyCheckAccounts },
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const input = {
  date: '2026-12-01',
  feeAccount: '  Expenses:Fees:Bank  ',
  places: [{ account: 'Assets:Bank', commodity: 'USD', amount: '100' }],
};

describe('saveMonthlyCheckAction', () => {
  beforeEach(() => {
    addTransactionsAudited.mockReset();
    saveMonthlyCheckAccounts.mockReset();
  });

  it('shows why a rejected save failed and keeps the old accounts', async () => {
    addTransactionsAudited.mockResolvedValue({
      ok: false,
      reason: 'quota',
      formError: 'This transaction would exceed your 5 MB journal limit.',
      fieldErrors: {},
    });
    expect(await saveMonthlyCheckAction(input)).toEqual({
      ok: false,
      message: 'This transaction would exceed your 5 MB journal limit.',
    });
    expect(saveMonthlyCheckAccounts).not.toHaveBeenCalled();
  });

  it('remembers the trimmed accounts once the save succeeds', async () => {
    addTransactionsAudited.mockResolvedValue({ ok: true });
    expect(
      await saveMonthlyCheckAction({
        ...input,
        unexplainedAccount: ' Expenses:Unknown ',
      })
    ).toEqual({ ok: true });
    expect(saveMonthlyCheckAccounts).toHaveBeenCalledWith('alice', {
      feeAccount: 'Expenses:Fees:Bank',
      unexplainedAccount: 'Expenses:Unknown',
    });
  });
});
