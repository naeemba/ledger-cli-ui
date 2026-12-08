import { expect } from 'vitest';

// Quadratic regexes took about 1 s on 50,000 spaces; linear ones take well
// under a millisecond on 100,000. One budget for every such check, so a slow
// runner raises it in one place.
const LINEAR_TIME_BUDGET_MILLISECONDS = 250;

export const longRunOfSpaces = ' '.repeat(100_000);

/** Fails when `run` takes long enough to be backtracking over a line. */
export const expectLinearTime = async (run: () => unknown) => {
  const start = performance.now();
  await run();
  expect(performance.now() - start).toBeLessThan(
    LINEAR_TIME_BUDGET_MILLISECONDS
  );
};
