import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { getJournalDir } from './layout';

describe('getJournalDir', () => {
  const previous = process.env.DATA_DIR;
  afterEach(() => {
    process.env.DATA_DIR = previous;
  });

  // The monthly check's preview includes the main journal from a temp dir;
  // a relative path would resolve there and ledger would not find the file.
  it('is absolute under the relative default DATA_DIR', () => {
    process.env.DATA_DIR = './data';
    expect(getJournalDir('u1')).toBe(path.resolve('data/journals/u1'));
  });
});
