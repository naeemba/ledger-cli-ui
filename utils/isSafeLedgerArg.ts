/** Reject argv flag-smuggling: a non-empty value that does not begin with '-'. */
export const isSafeLedgerArg = (value: string): boolean => {
  const trimmed = value.trim();
  return trimmed !== '' && !trimmed.startsWith('-');
};
