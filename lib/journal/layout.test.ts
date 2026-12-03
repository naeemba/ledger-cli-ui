import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { getJournalDir, journalDirectoryOf } from './layout';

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

describe('journalDirectoryOf', () => {
  const previous = process.env.DATA_DIR;
  afterEach(() => {
    process.env.DATA_DIR = previous;
  });

  // A zip's main file can sit in a subfolder and include its siblings above.
  it('is the user folder for a main file nested in it', () => {
    process.env.DATA_DIR = '/srv/data';
    expect(journalDirectoryOf('/srv/data/journals/u1/books/main.ledger')).toBe(
      '/srv/data/journals/u1'
    );
  });

  it("is the main file's own folder outside the journals root", () => {
    process.env.DATA_DIR = '/srv/data';
    expect(journalDirectoryOf('/tmp/scratch/main.ledger')).toBe('/tmp/scratch');
  });
});
