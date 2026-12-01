import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveMonthlyCheckAction } from './saveMonthlyCheck';

const { addTransactionAudited, saveMonthlyCheckFeeAccount } = vi.hoisted(
  () => ({
    addTransactionAudited: vi.fn(),
    saveMonthlyCheckFeeAccount: vi.fn(),
  })
);

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'alice' }),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: () => ({ allowed: true }),
  WRITE: 'write',
  RATE_LIMIT_MESSAGE: 'Too many requests.',
}));

vi.mock('@/features/transactions/actions/addTransactionAudited', () => ({
  addTransactionAudited,
}));

vi.mock('@/lib/settings', () => ({
  userSettingService: { saveMonthlyCheckFeeAccount },
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const input = {
  date: '2026-12-01',
  feeAccount: '  Expenses:Fees:Bank  ',
  places: [{ account: 'Assets:Bank', commodity: 'USD', amount: '100' }],
};

describe('saveMonthlyCheckAction', () => {
  beforeEach(() => {
    addTransactionAudited.mockReset();
    saveMonthlyCheckFeeAccount.mockReset();
  });

  it('shows why a rejected save failed and keeps the old fee account', async () => {
    addTransactionAudited.mockResolvedValue({
      ok: false,
      reason: 'quota',
      formError: 'This transaction would exceed your 5 MB journal limit.',
      fieldErrors: {},
    });
    expect(await saveMonthlyCheckAction(input)).toEqual({
      ok: false,
      message: 'This transaction would exceed your 5 MB journal limit.',
    });
    expect(saveMonthlyCheckFeeAccount).not.toHaveBeenCalled();
  });

  it('remembers the trimmed fee account once the save succeeds', async () => {
    addTransactionAudited.mockResolvedValue({ ok: true });
    expect(await saveMonthlyCheckAction(input)).toEqual({ ok: true });
    expect(saveMonthlyCheckFeeAccount).toHaveBeenCalledWith(
      'alice',
      'Expenses:Fees:Bank'
    );
  });
});
