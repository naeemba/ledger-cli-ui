import { describe, it, expect, vi } from 'vitest';
import { stopEscapeTheEditorUsed } from './LedgerEditor';

const press = (key: string, defaultPrevented: boolean) => {
  const stopPropagation = vi.fn();
  stopEscapeTheEditorUsed({ key, defaultPrevented, stopPropagation });
  return stopPropagation;
};

describe('stopEscapeTheEditorUsed', () => {
  it('keeps an Escape the editor used from reaching the enclosing dialog', () => {
    expect(press('Escape', true)).toHaveBeenCalledOnce();
  });

  it('lets an Escape the editor had no use for through to the dialog', () => {
    expect(press('Escape', false)).not.toHaveBeenCalled();
  });

  it('leaves every other key the editor handled alone', () => {
    expect(press('Enter', true)).not.toHaveBeenCalled();
  });
});
