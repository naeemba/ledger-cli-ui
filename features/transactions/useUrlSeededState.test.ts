import { describe, it, expect } from 'vitest';
import { followUrl } from './useUrlSeededState';

describe('followUrl', () => {
  it('reseeds a field whose URL value changed (Back to another payee)', () => {
    const payee = { value: 'Cafe', seen: 'Cafe' };
    expect(followUrl(payee, 'Market')).toEqual({
      value: 'Market',
      seen: 'Market',
    });
  });

  it('keeps what the user typed when the URL value for it is unchanged', () => {
    const q = { value: 'coff', seen: '' };
    expect(followUrl(q, '')).toBe(q);
  });
});
