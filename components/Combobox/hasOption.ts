/**
 * Whether `text` is one of `options`, ignoring case: "Kirt" typed over a KIRT
 * option is that option, not a new value, and with no "Use" row above it
 * Enter picks the option.
 */
export const hasOption = (options: string[], text: string): boolean => {
  const needle = text.trim().toLowerCase();
  return options.some((option) => option.toLowerCase() === needle);
};
