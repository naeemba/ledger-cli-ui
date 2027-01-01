import { describe, expect, it } from 'vitest';
import { linesOutsideCommentBlocks } from './commentBlocks';

describe('linesOutsideCommentBlocks', () => {
  it.each([
    ['comment', 'end comment'],
    ['test', 'end test'],
    ['comment', 'end test'],
    ['test', 'end comment'],
    ['!comment', 'end comment'],
    ['@test name', 'end test'],
    ['!!comment', 'end comment'],
    ['@!test name', 'end test'],
    ['comment\r', 'end comment\r'],
  ])('empties the lines from %j to %j', (opening, closing) => {
    const lines = ['before', opening, 'inside', closing, 'after'];
    expect(linesOutsideCommentBlocks(lines.join('\n'))).toEqual([
      'before',
      opening,
      '',
      '',
      'after',
    ]);
  });

  it.each(['end  comment', ' end comment'])(
    'does not end a block at %j',
    (line) => {
      const lines = ['comment', line, 'inside'];
      expect(linesOutsideCommentBlocks(lines.join('\n'))).toEqual([
        'comment',
        '',
        '',
      ]);
    }
  );

  it.each(['comments', ' comment'])('does not open a block at %j', (line) => {
    const lines = [line, 'after'];
    expect(linesOutsideCommentBlocks(lines.join('\n'))).toEqual(lines);
  });
});
