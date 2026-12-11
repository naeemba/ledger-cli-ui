import { hasOption } from './hasOption';

/**
 * The new value a Combobox offers for typed text, or null when there is none:
 * nothing typed, or what it becomes is already one of the options. Text some
 * option already contains is offered exactly as typed: "Blubank" over an
 * `Assets:Bank:Blubank` must not read as `Use "Assets:Blubank"`, a second
 * account beside the real one. `freeTextValue` only shapes a name nothing
 * matches.
 */
export const freeTextOption = (
  typed: string,
  options: string[],
  freeTextValue: (typed: string) => string
): string | null => {
  if (!typed) return null;
  const built = freeTextValue(typed);
  if (hasOption(options, built)) return null;
  const needle = typed.toLowerCase();
  const partlyMatches = options.some((option) =>
    option.toLowerCase().includes(needle)
  );
  const value = partlyMatches ? typed : built;
  return hasOption(options, value) ? null : value;
};
