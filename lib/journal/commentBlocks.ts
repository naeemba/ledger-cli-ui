// As ledger 3.4.1 reads them: either word ends a block the other one opened,
// and an `end  comment` with two spaces, or an indented one, ends nothing.
const COMMENT_BLOCK_START_REGEX = /^[!@]{0,2}(?:comment|test)(?:[ \t]|\r?$)/;
const COMMENT_BLOCK_END_REGEX = /^end (?:comment|test)/;

/**
 * The lines of a journal file, with those ledger skips as a `comment` or
 * `test` block left empty so the others keep their index. Not for
 * assertJournalConfined, which judges every line.
 */
export const linesOutsideCommentBlocks = (text: string): string[] => {
  let inBlock = false;
  return text.split('\n').map((line) => {
    if (inBlock) {
      inBlock = !COMMENT_BLOCK_END_REGEX.test(line);
      return '';
    }
    inBlock = COMMENT_BLOCK_START_REGEX.test(line);
    return line;
  });
};
