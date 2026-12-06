/** A `%T` total as its non-empty lines (one per commodity ledger could not convert). */
export const totalLines = (stdout: string): string[] =>
  stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
