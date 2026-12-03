import { describe, it, expect } from 'vitest';
import { followUrl, pushed, reset, typed } from './useUrlSeededState';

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

  it('keeps text typed after applying when the applied value lands', () => {
    let q = { value: '', seen: '' };
    q = typed(q, 'coffee', '');
    q = pushed(q, 'coffee');
    q = typed(q, 'coffee shop', '');
    q = followUrl(q, 'coffee');
    expect(q.value).toBe('coffee shop');
    // Back to the empty search then Forward to it reseeds both ways.
    q = followUrl(q, '');
    expect(q.value).toBe('');
    expect(followUrl(q, 'coffee').value).toBe('coffee');
  });

  it('reseeds on Back to a value whose push Clear preempted', () => {
    let q = { value: '', seen: '' };
    q = typed(q, 'coffee', '');
    q = pushed(q, 'coffee');
    q = reset('');
    q = followUrl(q, '');
    expect(followUrl(q, 'coffee').value).toBe('coffee');
  });

  it('keeps matching the list when a push preempts Clear', () => {
    let q = { value: 'coffee', seen: 'coffee' };
    q = reset('coffee');
    // Another filter navigates before /transactions lands, keeping q=coffee.
    expect(followUrl(q, 'coffee').value).toBe('coffee');
    // Had Clear landed instead, the box follows it to empty.
    expect(followUrl(q, '').value).toBe('');
  });
});
