import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listDeclaredDecimalsAction } from './actions';
import {
  forgetDeclaredDecimals,
  loadDeclaredDecimals,
} from './declaredDecimals';

vi.mock('./actions', () => ({ listDeclaredDecimalsAction: vi.fn() }));

const action = vi.mocked(listDeclaredDecimalsAction);

describe('loadDeclaredDecimals', () => {
  beforeEach(() => {
    forgetDeclaredDecimals();
    action.mockReset();
  });

  it('fetches again after a rate-limited fetch', async () => {
    action.mockResolvedValueOnce(null).mockResolvedValueOnce({ BTC: 8 });
    expect(await loadDeclaredDecimals()).toEqual({});
    expect(await loadDeclaredDecimals()).toEqual({ BTC: 8 });
    expect(action).toHaveBeenCalledTimes(2);
  });

  it('fetches again after a failed fetch', async () => {
    action
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ BTC: 8 });
    expect(await loadDeclaredDecimals()).toEqual({});
    expect(await loadDeclaredDecimals()).toEqual({ BTC: 8 });
    expect(action).toHaveBeenCalledTimes(2);
  });

  it('reuses a loaded map until it is forgotten', async () => {
    action.mockResolvedValue({ BTC: 8 });
    await loadDeclaredDecimals();
    await loadDeclaredDecimals();
    expect(action).toHaveBeenCalledTimes(1);
    forgetDeclaredDecimals();
    await loadDeclaredDecimals();
    expect(action).toHaveBeenCalledTimes(2);
  });

  it('keeps a newer fetch when an older one fails late', async () => {
    let failOlder!: (value: null) => void;
    action
      .mockReturnValueOnce(new Promise((resolve) => (failOlder = resolve)))
      .mockResolvedValueOnce({ BTC: 8 });
    const older = loadDeclaredDecimals();
    forgetDeclaredDecimals();
    await loadDeclaredDecimals();
    failOlder(null);
    await older;
    await loadDeclaredDecimals();
    expect(action).toHaveBeenCalledTimes(2);
  });
});
