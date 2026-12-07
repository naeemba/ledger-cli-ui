import { hasOption } from './hasOption';

/**
 * The new value a Combobox offers for typed text, or null when there is none:
 * nothing typed, or what it becomes is already one of the options.
 */
export const freeTextOption = (
  typed: string,
  options: string[],
  freeTextValue: (typed: string) => string
): string | null => {
  if (!typed) return null;
  const value = freeTextValue(typed);
  return hasOption(options, value) ? null : value;
};
