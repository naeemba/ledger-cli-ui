import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getFixBalancePreview } from './getFixBalancePreview';
import { redirect } from 'next/navigation';

const runLedger = vi.hoisted(() => vi.fn());
vi.mock('@/utils/runLedger', () => ({ default: runLedger }));

describe('getFixBalancePreview', () => {
  beforeEach(() => {
    runLedger.mockReset();
    runLedger.mockResolvedValue('');
  });

  it('returns failed when ledger cannot read the balance', async () => {
    runLedger.mockRejectedValue(new Error('ledger exited 1'));
    expect(await getFixBalancePreview('Assets:Cash', '100', 'USD')).toBe(
      'failed'
    );
  });

  it('lets an expired session redirect to sign-in', async () => {
    runLedger.mockImplementation(() => redirect('/sign-in'));
    await expect(
      getFixBalancePreview('Assets:Cash', '100', 'USD')
    ).rejects.toMatchObject({
      digest: expect.stringContaining('NEXT_REDIRECT'),
    });
  });

  it.each([
    ['a non-decimal target', 'abc', 'USD'],
    ['an empty unit', '100', '  '],
  ])('reads only the own balance with %s', async (_, target, unit) => {
    await getFixBalancePreview('Assets:Cash', target, unit);
    expect(runLedger).toHaveBeenCalledTimes(1);
  });

  it('reads both balances when there is a target to aim at', async () => {
    await getFixBalancePreview('Assets:Cash', '100', 'USD');
    expect(runLedger).toHaveBeenCalledTimes(2);
  });

  it('names the entry being edited in both reads', async () => {
    const uid = '01ARZ3NDEKTSV4RRFFQ69G5FAB';
    await getFixBalancePreview('Assets:Cash', '100', 'USD', uid);
    const reads = runLedger.mock.calls.map(([args]) => args.join(' '));
    expect(reads).toEqual([
      expect.stringContaining(uid),
      expect.stringContaining(uid),
    ]);
  });

  it('refuses a malformed uid without running ledger', async () => {
    expect(
      await getFixBalancePreview('Assets:Cash', '100', 'USD', 'x/) or (1')
    ).toBe('failed');
    expect(runLedger).not.toHaveBeenCalled();
  });
});
