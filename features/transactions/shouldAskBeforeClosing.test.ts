import { describe, expect, it } from 'vitest';
import {
  onlyClosesPicker,
  shouldAskBeforeClosing,
} from './shouldAskBeforeClosing';

describe('shouldAskBeforeClosing', () => {
  it('asks when something is typed and Escape is pressed', () => {
    expect(shouldAskBeforeClosing(true, 'escape-key')).toBe(true);
  });

  it('asks when something is typed and the user clicks outside', () => {
    expect(shouldAskBeforeClosing(true, 'outside-press')).toBe(true);
  });

  it('closes at once on the X / Close button even with something typed', () => {
    expect(shouldAskBeforeClosing(true, 'close-press')).toBe(false);
  });

  it('closes at once on Escape when nothing is typed', () => {
    expect(shouldAskBeforeClosing(false, 'escape-key')).toBe(false);
  });
});

describe('onlyClosesPicker', () => {
  it('keeps the entry when a press that began with a picker open lands outside', () => {
    expect(onlyClosesPicker('outside-press', true)).toBe(true);
  });

  it('dismisses as usual when no picker was open', () => {
    expect(onlyClosesPicker('outside-press', false)).toBe(false);
  });

  it('leaves Escape and the Close button to the usual rule', () => {
    expect(onlyClosesPicker('escape-key', true)).toBe(false);
    expect(onlyClosesPicker('close-press', true)).toBe(false);
  });
});
